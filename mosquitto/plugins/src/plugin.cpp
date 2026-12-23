#include <stdio.h>
#include <stdlib.h>
#include <mosquitto.h>
#include <mosquitto_plugin.h>
#include <curl/curl.h>
#include <nlohmann/json.hpp>
#include <unordered_map>
#include <cache.h>
#include "extract_topic.h"

extern "C" {
using json = nlohmann::json;

std::string build_url(const std::string& host, std::string port,
                      const std::string& uri) {
    std::string url = "http://" + host;
    if (port != "80" && port != "443") {
        url += ":" + port;
    }
    if (uri.empty() || uri[0] != '/') url += '/';
    url += uri;
    return url;
}

bool is_client_online(const std::string& client_id) {
    return mosquitto_client(client_id.c_str()) != nullptr;
}

// Structure to store configuration options read from config file
struct plugin_config {
    std::string offline_uri;
    std::string online_uri;
    std::string backend_username;
    std::string backend_password;
    std::string device_status_topic_request;
    std::string device_status_topic_response;
    std::string http_host;
    std::string http_port;
    int internal_port = 1883;
    bool auth_cache;
    bool acl_cache;
    uint32_t auth_cache_seconds = 0;
    uint32_t acl_cache_seconds = 0;
    std::string http_authcheck_uri;
    std::string http_aclcheck_uri;
    std::string http_method;
    std::string http_response_mode;
    AuthCache* auth = nullptr;
    AclCache* acl = nullptr;
};
static plugin_config* g_cfg = nullptr;

static int status_message_event_callback(int event_type, void *event_data, void *user_data) {
    if (event_type == MOSQ_EVT_MESSAGE) {
        struct mosquitto_evt_message *ed = (struct mosquitto_evt_message *)event_data;
        struct plugin_config *cfg = (struct plugin_config *)user_data;
        
        const char *client_id = mosquitto_client_id(ed->client);
        const char *username = mosquitto_client_username(ed->client);
        const char *payload = static_cast<const char*>(ed->payload);
        const size_t payloadlen = ed->payloadlen;
        char* rq_id = extract_topic_field(cfg->device_status_topic_request.c_str(), ed->topic, "{rq_id}");
        if (client_id && username && strcmp(username, cfg->backend_username.c_str()) == 0 && rq_id != NULL) {
            json response_payload = json::object();
            json parsed = json::parse(payload, payload + payloadlen, nullptr, false);
            if (!parsed.is_discarded() && parsed.is_array()) {
                for (const auto& item : parsed) {
                    if (item.is_string()) {
                        const std::string& client_id = item.get_ref<const std::string&>();
                        response_payload[client_id] = is_client_online(client_id);
                    }
                }
            }
            char* response_url = str_replace_and_return_new(cfg->device_status_topic_response.c_str(), "{rq_id}", rq_id);
            if (response_url != NULL) {
                std::string response_str = response_payload.dump();
                mosquitto_broker_publish_copy(
                    client_id,                  // Send directly to this client_id (do not broadcast)
                    response_url,                      // Topic that Device A is listening to (subscribed to)
                    response_str.length(),   // Data length
                    response_str.c_str(),           // Response content
                    1,                          // QoS (choose 1 or 0 as desired)
                    0,                          // Retain (false)
                    NULL
                );
            }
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
        if (client_id && client_id[0] != '\0' && username) {
            // Skip if it's the backendAdmin management client
            if (strcmp(username, cfg->backend_username.c_str()) == 0) {
                return MOSQ_ERR_SUCCESS;
            }

            printf("[Mosquitto Plugin] Client disconnected: %s\n", client_id);
            if (!cfg->offline_uri.length()) return MOSQ_ERR_SUCCESS;
            // Use URL from config file instead of hardcoded value
            CURL *curl = curl_easy_init();
            if (!curl) return MOSQ_ERR_AUTH;
            json data_json = json::object();
            data_json["clientid"] = std::string(client_id);
            data_json["username"] = std::string(username);
            std::string body = data_json.dump();
            const std::string url  = build_url(cfg->http_host, cfg->http_port, cfg->offline_uri);
            std::string response;
            curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
            curl_easy_setopt(curl, CURLOPT_POSTFIELDS, body.c_str());
            curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, (long)body.size());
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
    return MOSQ_ERR_SUCCESS;
}

// Callback nhận body HTTP response
static size_t write_cb(void* contents, size_t size, size_t nmemb, void* userp) {
    size_t total = size * nmemb;
    static_cast<std::string*>(userp)->append(static_cast<char*>(contents), total);
    return total;
}

static int basic_auth_event_callback(int event_type, void *event_data, void *user_data) {
    if (event_type != MOSQ_EVT_BASIC_AUTH) return MOSQ_ERR_SUCCESS;
    auto *ed  = (struct mosquitto_evt_basic_auth *)event_data;
    auto *cfg = (struct plugin_config *)user_data;
    if (!cfg) return MOSQ_ERR_AUTH;
    const int port = mosquitto_client_port(ed->client);
    const char *client_id_ptr = mosquitto_client_id(ed->client);
    const char *username  = ed->username;
    const char *password_ptr  = ed->password;
    if (!client_id_ptr || !username) return MOSQ_ERR_AUTH;
    uint16_t    pwd_len   = ed->password_len;
    std::string password = std::string(password_ptr ? password_ptr : "", pwd_len);
    std::string client_id = std::string(client_id_ptr);
    if (username == cfg->backend_username && password == cfg->backend_password && port == cfg->internal_port) return MOSQ_ERR_SUCCESS;
    if (cfg->auth) {
        std::optional<bool> cached = cfg->auth->get(client_id);
        if (cached.has_value()) {
            return *cached ? MOSQ_ERR_SUCCESS : MOSQ_ERR_AUTH;
        }
    }

    CURL *curl = curl_easy_init();
    if (!curl) return MOSQ_ERR_AUTH;
    json data_json = json::object();
    data_json["clientid"] = client_id;
    data_json["username"] = username;
    data_json["password"] = password;
    data_json["port"] = port;
    std::string body = data_json.dump();
    std::string url  = build_url(cfg->http_host, cfg->http_port, cfg->http_authcheck_uri);
    std::string response;
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, body.c_str());
    curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, (long)body.size());
    curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 2L);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 3L);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, write_cb);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &response);

    struct curl_slist *headers = nullptr;
    headers = curl_slist_append(headers, "Content-Type: application/json");
    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);

    CURLcode res = curl_easy_perform(curl);
    long status = 0;
    curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &status);
    curl_slist_free_all(headers);
    curl_easy_cleanup(curl);
    if (res != CURLE_OK) {
        fprintf(stderr, "[Plugin] basic auth curl failed: %s\n", curl_easy_strerror(res));
        return MOSQ_ERR_AUTH;
    }

    if (status == 200) {
        if (cfg->auth) cfg->auth->set(client_id, true);
        return MOSQ_ERR_SUCCESS;
    }

    if (status == 401 || status == 403) {
        if (cfg->auth) cfg->auth->set(client_id, false);
        fprintf(stderr, "[Plugin] basic auth denied (%ld)\n", status);
        return MOSQ_ERR_AUTH;
    }

    fprintf(stderr, "[Plugin] basic auth unexpected status %ld: %s\n",
            status, response.c_str());
    return MOSQ_ERR_AUTH;
}

static int connect_event_callback(int event_type, void *event_data, void *user_data) {
    if (event_type != MOSQ_EVT_CONNECT) return MOSQ_ERR_SUCCESS;

    auto *ed  = (struct mosquitto_evt_connect *)event_data;
    auto *cfg = (struct plugin_config *)user_data;
    if (!cfg) return MOSQ_ERR_SUCCESS;

    const char *cid = mosquitto_client_id(ed->client);
    if (!cid) return MOSQ_ERR_SUCCESS;
    if (cfg->online_uri.empty()) return MOSQ_ERR_SUCCESS;

    const char *username = mosquitto_client_username(ed->client);
    if (!username) return MOSQ_ERR_SUCCESS;

    // --- payload ---
    json data_json = json::object();
    data_json["clientid"] = std::string(cid);
    data_json["username"] = std::string(username ? username : "");

    std::string body = data_json.dump();
    std::string url  = build_url(cfg->http_host, cfg->http_port, cfg->online_uri);

    CURL *curl = curl_easy_init();
    if (!curl) return MOSQ_ERR_SUCCESS;

    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, body.c_str());
    curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, (long)body.size());
    curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 2L);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 3L);

    struct curl_slist *headers = nullptr;
    headers = curl_slist_append(headers, "Content-Type: application/json");
    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);

    CURLcode res = curl_easy_perform(curl);
    if (res != CURLE_OK) {
        fprintf(stderr, "[Plugin] connect notify failed: %s\n", curl_easy_strerror(res));
    }

    curl_slist_free_all(headers);
    curl_easy_cleanup(curl);

    return MOSQ_ERR_SUCCESS;
}

static int acl_event_callback(int event_type, void *event_data, void *user_data) {
    if (event_type != MOSQ_EVT_ACL_CHECK) return MOSQ_ERR_SUCCESS;

    auto *ed  = (struct mosquitto_evt_acl_check *)event_data;
    auto *cfg = (struct plugin_config *)user_data;
    if (!cfg) return MOSQ_ERR_ACL_DENIED;   // fail-safe
    int access = ed->access;   // MOSQ_ACL_READ / WRITE / SUBSCRIBE / UNSUBSCRIBE
    if (access == MOSQ_ACL_UNSUBSCRIBE) return MOSQ_ERR_SUCCESS;
    const char *cid = mosquitto_client_id(ed->client);
    if (!cid) return MOSQ_ERR_ACL_DENIED;
    std::string client_id(cid);

    const char *topic_ptr = ed->topic;
    if (!topic_ptr) return MOSQ_ERR_ACL_DENIED;
    std::string topic(topic_ptr);
    const char *username_ptr = mosquitto_client_username(ed->client);
    if (!username_ptr) return MOSQ_ERR_ACL_DENIED;
    std::string username(username_ptr);
    if (username == cfg->backend_username) return MOSQ_ERR_SUCCESS;

    // --- 1. cache hit ---
    if (cfg->acl) {
        std::optional<bool> cached = cfg->acl->get(client_id, access, topic);
        if (cached.has_value()) {
            return *cached ? MOSQ_ERR_SUCCESS : MOSQ_ERR_ACL_DENIED;
        }
    }

    // --- 2. build request ---
    json data_json = json::object();
    data_json["clientid"] = client_id;
    data_json["topic"]    = topic;
    data_json["acc"]   = access;
    data_json["username"]   = username;

    std::string body = data_json.dump();
    std::string url  = build_url(cfg->http_host, cfg->http_port, cfg->http_aclcheck_uri);

    CURL *curl = curl_easy_init();
    if (!curl) return MOSQ_ERR_ACL_DENIED;

    std::string response;
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, body.c_str());
    curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, (long)body.size());
    curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 2L);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 3L);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, write_cb);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &response);

    struct curl_slist *headers = nullptr;
    headers = curl_slist_append(headers, "Content-Type: application/json");
    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);

    CURLcode res = curl_easy_perform(curl);
    long status = 0;
    curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &status);
    curl_slist_free_all(headers);
    curl_easy_cleanup(curl);

    if (res != CURLE_OK) {
        fprintf(stderr, "[Plugin] acl curl failed: %s\n", curl_easy_strerror(res));
        return MOSQ_ERR_ACL_DENIED;
    }

    if (status == 200) {
        if (cfg->acl) cfg->acl->set(client_id, access, topic, true);
        return MOSQ_ERR_SUCCESS;
    }

    if (status == 401 || status == 403) {
        if (cfg->acl) cfg->acl->set(client_id, access, topic, false);
        fprintf(stderr, "[Plugin] acl denied (%ld) client=%s topic=%s access=%d\n",
                status, client_id.c_str(), topic.c_str(), access);
        return MOSQ_ERR_ACL_DENIED;
    }

    fprintf(stderr, "[Plugin] acl unexpected status %ld: %s\n",
            status, response.c_str());
    return MOSQ_ERR_ACL_DENIED;
}

int mosquitto_plugin_version(int supported_version_count, const int *supported_versions) {
    return MOSQ_PLUGIN_VERSION;
}

int mosquitto_plugin_init(mosquitto_plugin_id_t *identifier, void **user_data, struct mosquitto_opt *auth_opts, int auth_opt_count) {
    curl_global_init(CURL_GLOBAL_ALL);

    // Allocate memory for config structure
    g_cfg = new plugin_config();
    if (!g_cfg) return MOSQ_ERR_NOMEM;
    
    // Default values in case not specified in config
    g_cfg->offline_uri = "http://backend:3456/api/devices/offline";
    const char *env_val_username = getenv("BACKEND_USERNAME");
    const char *env_val_password = getenv("BACKEND_PASSWORD");
    if (!env_val_username || !env_val_password) return MOSQ_ERR_INVAL;
    g_cfg->backend_username = std::string(env_val_username);
    g_cfg->backend_password = std::string(env_val_password);
    // Read configuration options passed from mosquitto.conf
    for (int i = 0; i < auth_opt_count; i++) {
        printf("[Config Debug] Key: %s, Value: %s\n", auth_opts[i].key, auth_opts[i].value);
        if (!auth_opts[i].value || !auth_opts[i].key) continue;
        if (strcmp(auth_opts[i].key, "offline_uri") == 0) {
            g_cfg->offline_uri = std::string(auth_opts[i].value);
        } else if (strcmp(auth_opts[i].key, "online_uri") == 0) {
            g_cfg->online_uri = std::string(auth_opts[i].value);
        } else if (strcmp(auth_opts[i].key, "device_status_topic_request") == 0) {
            g_cfg->device_status_topic_request = std::string(auth_opts[i].value);
        } else if (strcmp(auth_opts[i].key, "device_status_topic_response") == 0) {
            g_cfg->device_status_topic_response = std::string(auth_opts[i].value);
        } else if (strcmp(auth_opts[i].key, "http_host") == 0) {
            g_cfg->http_host = std::string(auth_opts[i].value);
        } else if (strcmp(auth_opts[i].key, "http_port") == 0) {
            g_cfg->http_port = std::string(auth_opts[i].value);
        } else if (strcmp(auth_opts[i].key, "auth_cache") == 0) {
            g_cfg->auth_cache = std::string(auth_opts[i].value) == "true";
        } else if (strcmp(auth_opts[i].key, "acl_cache") == 0) {
            g_cfg->acl_cache = std::string(auth_opts[i].value) == "true";
        } else if (strcmp(auth_opts[i].key, "auth_cache_seconds") == 0) {
            try {
                g_cfg->auth_cache_seconds = static_cast<uint32_t>(std::stoul(auth_opts[i].value));
            } catch (const std::exception& e) {
                fprintf(stderr, "[Config] Invalid auth_cache_seconds '%s': %s\n",
                        auth_opts[i].value, e.what());
                g_cfg->auth_cache_seconds = 0;   // fallback
            }
        } else if (strcmp(auth_opts[i].key, "acl_cache_seconds") == 0) {
            try {
                g_cfg->acl_cache_seconds = static_cast<uint32_t>(std::stoul(auth_opts[i].value));
            } catch (const std::exception& e) {
                fprintf(stderr, "[Config] Invalid acl_cache_seconds '%s': %s\n",
                        auth_opts[i].value, e.what());
                g_cfg->acl_cache_seconds = 0;   // fallback
            }
        } else if (strcmp(auth_opts[i].key, "internal_port") == 0) {
            try {
                g_cfg->internal_port = static_cast<int>(std::stoul(auth_opts[i].value));
            } catch (const std::exception& e) {
                fprintf(stderr, "[Config] Invalid internal_port '%s': %s\n",
                        auth_opts[i].value, e.what());
                g_cfg->internal_port = 1883;   // fallback
            }
        }
        else if (strcmp(auth_opts[i].key, "http_authcheck_uri") == 0) {
            g_cfg->http_authcheck_uri = std::string(auth_opts[i].value);
        }
        else if (strcmp(auth_opts[i].key, "http_aclcheck_uri") == 0) {
            g_cfg->http_aclcheck_uri = std::string(auth_opts[i].value);
        }
        else if (strcmp(auth_opts[i].key, "http_method") == 0) {
            g_cfg->http_method = std::string(auth_opts[i].value);
        }
        else if (strcmp(auth_opts[i].key, "http_response_mode") == 0) {
            g_cfg->http_response_mode = std::string(auth_opts[i].value);
        }
    }

    if (g_cfg->auth_cache) {
        g_cfg->auth = new AuthCache(2000, std::chrono::seconds{g_cfg->auth_cache_seconds});
    }
    if (g_cfg->acl_cache) {
        g_cfg->acl = new AclCache(10000, std::chrono::seconds{g_cfg->acl_cache_seconds});
    }

    // Pass config structure to user_data for use in callbacks
    *user_data = g_cfg;

    int rc = mosquitto_callback_register(identifier, MOSQ_EVT_DISCONNECT, dc_event_callback, NULL, g_cfg);
    if (rc != MOSQ_ERR_SUCCESS) {
        fprintf(stderr, "[Mosquitto Plugin] Failed to register disconnect callback: %d\n", rc);
        return rc;
    }

    rc = mosquitto_callback_register(identifier, MOSQ_EVT_BASIC_AUTH, basic_auth_event_callback, NULL, g_cfg);
    if (rc != MOSQ_ERR_SUCCESS) {
        fprintf(stderr, "[Mosquitto Plugin] Failed to register basic auth callback: %d\n", rc);
        return rc;
    }

    rc = mosquitto_callback_register(identifier, MOSQ_EVT_MESSAGE, status_message_event_callback, NULL, g_cfg);
    if (rc != MOSQ_ERR_SUCCESS) {
        fprintf(stderr, "[Mosquitto Plugin] Failed to register device status message callback: %d\n", rc);
        return rc;
    }

    rc = mosquitto_callback_register(identifier, MOSQ_EVT_CONNECT, connect_event_callback, NULL, g_cfg);
    if (rc != MOSQ_ERR_SUCCESS) {
        fprintf(stderr, "[Mosquitto Plugin] Failed to register connect callback: %d\n", rc);
        return rc;
    }

    rc = mosquitto_callback_register(identifier, MOSQ_EVT_ACL_CHECK, acl_event_callback, NULL, g_cfg);
    if (rc != MOSQ_ERR_SUCCESS) {
        fprintf(stderr, "[Mosquitto Plugin] Failed to register acl callback: %d\n", rc);
        return rc;
    }

    printf("[Mosquitto Plugin] Initialized with Webhook URL: %s\n", g_cfg->offline_uri);
    return MOSQ_ERR_SUCCESS;
}

int mosquitto_plugin_cleanup(void *user_data, struct mosquitto_opt *auth_opts, int auth_opt_count) {
    if (user_data) {
        free(user_data); // Free allocated config memory
    }
    curl_global_cleanup();
    return MOSQ_ERR_SUCCESS;
}

// int mosquitto_auth_plugin_version(void) {
//     return 5;
// }

}
