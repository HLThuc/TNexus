#include <malloc.h>
#include <string.h>
#include <stdarg.h>

#ifndef SIMPLE_STRING_H
#define SIMPLE_STRING_H 

typedef struct {
    unsigned int length;
    char* value;
} simple_string;

simple_string* ss_create(const char* content);

void ss_cat(simple_string* first, const simple_string* second);
void ss_cat_str(simple_string* first, const char* second);
void ss_cat_vars(simple_string* first, const char *format, ...);

void ss_free(simple_string* var);

#endif