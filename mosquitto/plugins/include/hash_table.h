#ifndef HASH_TABLE
#define HASH_TABLE
#include <malloc.h>
#include <string.h>
#include <pthread.h>
#define MAX_HASH_LEN 65537L

/**
 * @details DJB2 hash algorithm
 */
unsigned long hash_string(const char *str);

struct linked_list
{
    struct linked_list* prev;
    char* key;
    char* val;
    struct linked_list* next;
};

typedef struct linked_list linked_list;

linked_list* create_new_ll(const char* key, const char* val);

void hset(linked_list** hash_table, const char* key, const char* val);

char* hget(linked_list** hash_table, const char* key);

int hexist(linked_list** hash_table, const char* key);

void hdel(linked_list** hash_table, const char*key);

void free_hash_table(linked_list** hash_table);

void free_lock();

#endif
