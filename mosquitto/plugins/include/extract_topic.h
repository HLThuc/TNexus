#ifndef EXTRACT_TOPIC
#define EXTRACT_TOPIC
#include <malloc.h>
#include <string.h>
extern "C" {
char* extract_topic_field(const char* std_topic, const char* checking_topic, const char* sign_str);
char* str_replace_and_return_new(const char* src, const char* find_and_replace, const char* by_str);
}
#endif
