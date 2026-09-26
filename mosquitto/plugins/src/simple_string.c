#include "simple_string.h"

simple_string* ss_create(const char* content) {
    if (content == NULL) return NULL;
    unsigned int length = strlen(content);
    simple_string* new_ss = (simple_string*) malloc(sizeof(simple_string));
    if (new_ss == NULL) return NULL;
    new_ss->value = (char*) malloc(sizeof(char) * (length + 1));
    if (new_ss->value == NULL) {
        free(new_ss);
        return NULL;
    }
    new_ss->length = length;
    strcpy(new_ss->value, content);
    return new_ss;
}

void ss_cat(simple_string* first, const simple_string* second) {
    if (first == NULL || second == NULL) return;
    const unsigned int res_len = first->length + second->length;
    char* new_ptr = (char*) realloc(first->value, sizeof(char) * (res_len + 1));
    if (new_ptr == NULL) return;
    first->length = res_len;
    first->value = new_ptr;
    strcat(first->value, second->value);
    return;
}

void ss_cat_str(simple_string* first, const char* second) {
    if (first == NULL || second == NULL) return;
    const unsigned int res_len = first->length + strlen(second);
    char* new_ptr = (char*) realloc(first->value, sizeof(char) * (res_len + 1));
    if (new_ptr == NULL) return;
    first->length = res_len;
    first->value = new_ptr;
    strcat(first->value, second);
    return;
}

void ss_cat_vars(simple_string* first, const char *format, ...) {
    if (first == NULL) return;
    va_list args;
    va_start(args, format);
    va_list args_copy;
    va_copy(args_copy, args);
    int required_len = vsnprintf(NULL, 0, format, args_copy);
    va_end(args_copy);
    if (required_len < 0) {
        va_end(args);
        return;
    }
    
    char* formated_str = (char*) malloc(sizeof(char) * (required_len + 1));
    if (formated_str == NULL) {
        va_end(args);
        return;
    }
    vsnprintf(formated_str, required_len + 1, format, args);
    ss_cat_str(first, formated_str);
    free(formated_str);
    // clean
    
    va_end(args);
    return;
}

void ss_free(simple_string* var) {
    if (var == NULL) return;
    free(var->value);
    free(var);
}
