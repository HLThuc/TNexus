#include "hash_table.h"

pthread_rwlock_t rwlock = PTHREAD_RWLOCK_INITIALIZER;

/**
 * @details DJB2 hash algorithm
 */
unsigned long hash_string(const char *str) {
    unsigned long hash = 5381;
    int c;

    while ((c = *str++)) {
        // hash * 33 + c
        hash = ((hash << 5) + hash) + c; 
    }
    return hash % MAX_HASH_LEN;
}

linked_list* create_new_ll(const char* key, const char* val) {
    linked_list* new_item = (linked_list*) malloc(sizeof(linked_list));
    new_item->prev = NULL;
    new_item->next = NULL;
    new_item->key = strdup(key);
    new_item->val = strdup(val);
    return new_item;
}

void hset(linked_list** hash_table, const char* key, const char* val) {
    const unsigned long index = hash_string(key);
    pthread_rwlock_wrlock(&rwlock);
    if (hash_table[index] == NULL) {
        hash_table[index] = create_new_ll(key, val);
        pthread_rwlock_unlock(&rwlock);
        return;
    }

    for(linked_list* current = hash_table[index]; ;current = current->next) {
        if (strcmp(current->key, key) == 0) {
            char* save_val = strdup(val);
            free(current->val);
            current->val = save_val;
            break;
        }
        if (current->next == NULL) {
            linked_list* new_tail = create_new_ll(key,val);
            new_tail->prev = current;
            current->next = new_tail;
            break;
        }
    }
    pthread_rwlock_unlock(&rwlock);
    return;
}

/**
 * return strdup, must free after used
 */
char* hget(linked_list** hash_table, const char* key) {
    const unsigned long index = hash_string(key);
    pthread_rwlock_rdlock(&rwlock);
    for(linked_list* current = hash_table[index]; current != NULL; current = current->next) {
        if (strcmp(current->key, key) == 0) {
            char* cp_val = strdup(current->val);
            pthread_rwlock_unlock(&rwlock);
            return cp_val;
        }
    }
    pthread_rwlock_unlock(&rwlock);
    return NULL;
}

void hdel(linked_list** hash_table, const char* key) {
    const unsigned long index = hash_string(key);
    pthread_rwlock_wrlock(&rwlock);
    if (hash_table[index] == NULL) {
        pthread_rwlock_unlock(&rwlock);
        return;
    }
    for(linked_list* current = hash_table[index]; current != NULL; current = current->next) {
        if (strcmp(current->key, key) == 0) {
            free(current->key);
            free(current->val);
            current->key = NULL;
            current->val = NULL;

            linked_list* prev = current->prev;
            linked_list* next = current->next;
            if (prev != NULL) {
                prev->next = next;
            }
            if (next != NULL) {
                next->prev = prev;
            }
            if (current == hash_table[index]) {
                hash_table[index] = next;
            }
            free(current);
            break;
        }
    }
    pthread_rwlock_unlock(&rwlock);
}

void free_hash_table(linked_list** hash_table) {
    pthread_rwlock_wrlock(&rwlock);
    for(int i = 0; i < MAX_HASH_LEN; ++i) {
        for(linked_list* current = hash_table[i]; current != NULL ;) {
            free(current->key);
            free(current->val);
            linked_list* next = current->next;
            free(current);
            current = next;
        }
    }
    free(hash_table);
    pthread_rwlock_unlock(&rwlock);
}

void free_lock() {
    pthread_rwlock_destroy(&rwlock);
}
