#include <stdio.h>
#include <stdlib.h>
#include <mosquitto.h>
#include <mosquitto_plugin.h>
#include <curl/curl.h>
#include "hash_table.h"
#include "extract_topic.h"
#include "cJSON.h"
#include "simple_string.h"

// Structure to store configuration options read from config file
struct plugin_config {
    char offline_url[512];
    char backend_username[255];
    char device_status_topic_request[255];
    char device_status_topic_response[255];
    linked_list** hashtable;
};

static int status_message_event_callback(int event_type, void *event_data, void *user_data) {
    if (event_type == MOSQ_EVT_MESSAGE) {
        struct mosquitto_evt_message *ed = (struct mosquitto_evt_message *)event_data;
        struct plugin_config *cfg = (struct plugin_config *)user_data;
        
        const char *client_id = mosquitto_client_id(ed->client);
        const char *username = mosquitto_client_username(ed->client);
        const void *payload = ed->payload;
        const uint32_t payloadlen = ed->payloadlen;
        char* rq_id = extract_topic_field(cfg->device_status_topic_request, ed->topic, "{rq_id}");
        if (client_id && username && strcmp(username, cfg->backend_username) == 0 && rq_id != NULL) {
            simple_string* response_payload = ss_create("");
            cJSON* parsed = cJSON_ParseWithLength(payload, payloadlen);
            if (cJSON_IsArray(parsed)) {
                cJSON* current = NULL;
                int i = 0;
                cJSON_ArrayForEach(current, parsed) {
                    if (!cJSON_IsString(current) || current->valuestring == NULL) {
                        continue; 
                    }
                    char* is_online = hexist(cfg->hashtable, current->valuestring) ? "true" : "false";
                    if (i == 0) {
                        ss_cat_vars(response_payload, "{\"%s\":%s", current->valuestring, is_online);
                    } else {
                        ss_cat_vars(response_payload, ",\"%s\":%s", current->valuestring, is_online);
                    }
                    ++i;
                }
                if (i > 0 && response_payload->length) {
                    ss_cat_str(response_payload, "}");
                }
            } else {
                ss_cat_str(response_payload, "{}");
            }
            char* response_url = str_replace_and_return_new(cfg->device_status_topic_response, "{rq_id}", rq_id);
            if (response_url != NULL) {
                mosquitto_broker_publish_copy(
                    client_id,                  // Send directly to this client_id (do not broadcast)
                    response_url,                      // Topic that Device A is listening to (subscribed to)
                    response_payload->length,   // Data length
                    response_payload->value,           // Response content
                    1,                          // QoS (choose 1 or 0 as desired)
                    0,                          // Retain (false)
                    NULL
                );
            }
            cJSON_Delete(parsed);
            ss_free(response_payload);
            free(response_url);
        }
        free(rq_id);
    }
    return MOSQ_ERR_SUCCESS;
}

static int dc_event_callback(int event_type, void *event_data, void *user_data) {
    if (event_type == MOSQ_EVT_DISCONNECT) {
        struct mosquitto_evt_disconnect *ed = (struct mosquitto_evt_disconnect *)event_data;
        struct plugin_config *cfg = (struct plugin_config *)user_data;
        
        const char *client_id = mosquitto_client_id(ed->client);
        const char *username = mosquitto_client_username(ed->client);
        if (client_id && username) {
            hdel(cfg->hashtable, client_id);
            // Skip if it's the backendAdmin management client
            if (strcmp(username, cfg->backend_username) == 0) {
                return MOSQ_ERR_SUCCESS;
            }

            printf("[Mosquitto Plugin] Client disconnected: %s\n", client_id);

            CURL *curl = curl_easy_init();
            if (curl && cfg) {
                char post_data[256];
                snprintf(post_data, sizeof(post_data), "{\"clientId\":\"%s\",\"username\":\"%s\"}", client_id, username);

                // Use URL from config file instead of hardcoded value
                curl_easy_setopt(curl, CURLOPT_URL, cfg->offline_url);
                curl_easy_setopt(curl, CURLOPT_POSTFIELDS, post_data);
                curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 2L);
                curl_easy_setopt(curl, CURLOPT_TIMEOUT, 3L);
                
                struct curl_slist *headers = NULL;
                headers = curl_slist_append(headers, "Content-Type: application/json");
                curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);

                CURLcode res = curl_easy_perform(curl);
                if (res != CURLE_OK) {
                    fprintf(stderr, "[Mosquitto Plugin] curl_easy_perform() failed: %s\n", curl_easy_strerror(res));
                } else {
                    printf("[Mosquitto Plugin] HTTP POST sent successfully!\n");
                }

                curl_slist_free_all(headers);
                curl_easy_cleanup(curl);
            }
        }
    }
    return MOSQ_ERR_SUCCESS;
}

static int connect_event_callback(int event_type, void *event_data, void *user_data) {
    if (event_type == MOSQ_EVT_BASIC_AUTH) {
        struct mosquitto_evt_connect *ed = (struct mosquitto_evt_connect *)event_data;
        struct plugin_config *cfg = (struct plugin_config *)user_data;
        
        const char *client_id = mosquitto_client_id(ed->client);
        const char *username = mosquitto_client_username(ed->client);
        if (client_id) {
            hset(cfg->hashtable, client_id, "t");
            printf("new device connected: %s\n", client_id);
        }
        return MOSQ_ERR_PLUGIN_DEFER;
    }
    return MOSQ_ERR_SUCCESS;
}

int mosquitto_plugin_version(int supported_version_count, const int *supported_versions) {
    return MOSQ_PLUGIN_VERSION;
}

int mosquitto_plugin_init(mosquitto_plugin_id_t *identifier, void **user_data, struct mosquitto_opt *auth_opts, int auth_opt_count) {
    curl_global_init(CURL_GLOBAL_ALL);

    // Allocate memory for config structure
    struct plugin_config *cfg = (struct plugin_config *)malloc(sizeof(struct plugin_config));
    if (!cfg) return MOSQ_ERR_NOMEM;
    cfg->hashtable = (linked_list**) calloc(MAX_HASH_LEN, sizeof(linked_list*));
    
    // Default values in case not specified in config
    strcpy(cfg->offline_url, "http://backend:3456/api/devices/offline");
    const char *env_val = getenv("BACKEND_USERNAME");
    if (!env_val) return MOSQ_ERR_INVAL;
    snprintf(cfg->backend_username, sizeof(cfg->backend_username), "%s", env_val);

    // Read configuration options passed from mosquitto.conf
    for (int i = 0; i < auth_opt_count; i++) {
        printf("[Config Debug] Key: %s, Value: %s\n", auth_opts[i].key, auth_opts[i].value);
        if (strcmp(auth_opts[i].key, "offline_url") == 0) {
            strncpy(cfg->offline_url, auth_opts[i].value, sizeof(cfg->offline_url) - 1);
            cfg->offline_url[sizeof(cfg->offline_url) - 1] = '\0';
            cfg->offline_url[strcspn(cfg->offline_url, "\r\n")] = 0;
        } else if (strcmp(auth_opts[i].key, "device_status_topic_request") == 0) {
            strncpy(cfg->device_status_topic_request, auth_opts[i].value, sizeof(cfg->device_status_topic_request) - 1);
            cfg->device_status_topic_request[sizeof(cfg->device_status_topic_request) - 1] = '\0';
            cfg->device_status_topic_request[strcspn(cfg->device_status_topic_request, "\r\n")] = 0;
        } else if (strcmp(auth_opts[i].key, "device_status_topic_response") == 0) {
            strncpy(cfg->device_status_topic_response, auth_opts[i].value, sizeof(cfg->device_status_topic_response) - 1);
            cfg->device_status_topic_response[sizeof(cfg->device_status_topic_response) - 1] = '\0';
            cfg->device_status_topic_response[strcspn(cfg->device_status_topic_response, "\r\n")] = 0;
        }
    }

    // Pass config structure to user_data for use in callbacks
    *user_data = cfg;

    int rc = mosquitto_callback_register(identifier, MOSQ_EVT_DISCONNECT, dc_event_callback, NULL, cfg);
    if (rc != MOSQ_ERR_SUCCESS) {
        fprintf(stderr, "[Mosquitto Plugin] Failed to register disconnect callback: %d\n", rc);
        free_hash_table(cfg->hashtable);
        free_lock();
        free(cfg);
        free(cfg->backend_username);
        return rc;
    }

    rc = mosquitto_callback_register(identifier, MOSQ_EVT_BASIC_AUTH, connect_event_callback, NULL, cfg);
    if (rc != MOSQ_ERR_SUCCESS) {
        fprintf(stderr, "[Mosquitto Plugin] Failed to register connect callback: %d\n", rc);
        free_hash_table(cfg->hashtable);
        free_lock();
        free(cfg);
        free(cfg->backend_username);
        return rc;
    }

    rc = mosquitto_callback_register(identifier, MOSQ_EVT_MESSAGE, status_message_event_callback, NULL, cfg);
    if (rc != MOSQ_ERR_SUCCESS) {
        fprintf(stderr, "[Mosquitto Plugin] Failed to register device status message callback: %d\n", rc);
        free_hash_table(cfg->hashtable);
        free_lock();
        free(cfg);
        free(cfg->backend_username);
        return rc;
    }

    printf("[Mosquitto Plugin] Initialized with Webhook URL: %s\n", cfg->offline_url);
    return MOSQ_ERR_SUCCESS;
}

int mosquitto_plugin_cleanup(void *user_data, struct mosquitto_opt *auth_opts, int auth_opt_count) {
    if (user_data) {
        struct plugin_config *cfg = (struct plugin_config *)user_data;
        free_hash_table(cfg->hashtable);
        free_lock();
        free(user_data); // Free allocated config memory
        free(cfg->backend_username);
    }
    curl_global_cleanup();
    return MOSQ_ERR_SUCCESS;
}