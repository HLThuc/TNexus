#include "extract_topic.h"

extern "C" {

char* extract_topic_field(const char* std_topic, const char* checking_topic, const char* sign_str) {
    int std_topic_len = strlen(std_topic);
    int checking_topic_len = strlen(checking_topic);
    int sign_str_len = strlen(sign_str);
    int current_std_slash_pos = 0;
    int current_checking_slash_pos = 0;
    unsigned char is_bypass_field = 0;
    int std_match_start_pos = -1;
    int res_start_pos = -1;
    int res_len = 0;
    unsigned char found_std = 0;
    unsigned char found_res = 0;
    for(int std_i = 0, ck_i = 0; std_i < std_topic_len || ck_i < checking_topic_len; ) {
        if (std_topic[std_i] == '{' && (std_i == 0 || std_topic[std_i - 1] == '/')) {
            is_bypass_field = 1;
            if (!found_std) {
                res_start_pos = ck_i;
                std_match_start_pos = std_i;
            }
        }
        if (std_topic[std_i] == '/' || std_topic[std_i] == '\0') {
            ++current_std_slash_pos;
            if (std_match_start_pos != -1 && !found_std) {
                found_std = 1;
            }
        }
        if (checking_topic[ck_i] == '/' || checking_topic[ck_i] == '\0') {
            ++current_checking_slash_pos;
            if (std_match_start_pos != -1 && !found_res) {
                found_res = 1;
            }
        } else if (std_match_start_pos != -1 && !found_res) ++res_len;
        if (std_match_start_pos != -1 && !found_std && (
            std_i - std_match_start_pos > sign_str_len ||
            sign_str[std_i - std_match_start_pos] != std_topic[std_i]
        )) {
            res_start_pos = -1;
            std_match_start_pos = -1;
            res_len = 0;
            found_res = 0;
        }
        if (!is_bypass_field && std_topic[std_i] != checking_topic[ck_i]) {
            return NULL;
        }
        while (current_std_slash_pos < current_checking_slash_pos && is_bypass_field && std_i < std_topic_len) {
            ++std_i;
            if (std_topic[std_i] == '/' || std_topic[std_i] == '\0') {
                ++current_std_slash_pos;
                if (current_std_slash_pos != current_checking_slash_pos || std_topic[std_i - 1] != '}') {
                    return NULL;
                }
                is_bypass_field = 0;
                if (std_match_start_pos != -1 && !found_std) {
                    found_std = 1;
                }
            }
            if (std_match_start_pos != -1 && !found_std &&(
                std_i - std_match_start_pos >= sign_str_len ||
                sign_str[std_i - std_match_start_pos] != std_topic[std_i]
            )) {
                res_start_pos = -1;
                std_match_start_pos = -1;
                res_len = 0;
                found_res = 0;
            }
        }
        while (current_checking_slash_pos < current_std_slash_pos && is_bypass_field && ck_i < checking_topic_len) {
            ++ck_i;
            if (checking_topic[ck_i] == '/' || checking_topic[ck_i] == '\0') {
                ++current_checking_slash_pos;
                if (current_std_slash_pos != current_checking_slash_pos || std_topic[std_i - 1] != '}') {
                    return NULL;
                }
                is_bypass_field = 0;
                if (std_match_start_pos != -1 && !found_res) {
                    found_res = 1;
                }
            }
            if (std_match_start_pos != -1 && !found_res) ++res_len;
        }
        if (std_i < std_topic_len) ++std_i;
        if (ck_i < checking_topic_len) ++ck_i;
    }
    if (res_len > 0 && res_start_pos != -1) {
        char* res = (char*) malloc(sizeof(char) * (res_len + 1));
        strncpy(res, checking_topic + res_start_pos, res_len);
        res[res_len] = '\0';
        return res;
    }
    char* res = (char*) malloc(sizeof(char));
    res[0] = '\0';
    return res;
}

char* str_replace_and_return_new(const char* src, const char* find_and_replace, const char* by_str) {
    size_t len = strlen(src);
    size_t find_str_len = strlen(find_and_replace);
    int matched_count = 0;
    int start_match_pos = 0;
    for (size_t i = 0; i < len; ++i) {
        // not match before and match in current char
        if (!matched_count && src[i] == find_and_replace[0]) {
            start_match_pos = i;
            ++matched_count;
        } else if (matched_count && src[i] == find_and_replace[i - start_match_pos]) {
            ++matched_count;
            if (matched_count == find_str_len) {
                break;
            }
        } else {
            start_match_pos = 0;
            matched_count = 0;
        }
    }
    if (!matched_count) return NULL;
    const int head_len = start_match_pos;
    const int tail_len = len - (start_match_pos + find_str_len);
    char* result = (char*) malloc(sizeof(char) * (head_len + tail_len + strlen(by_str) + 1));
    memcpy(result, src, head_len);
    result[head_len] = '\0';
    strcat(result, by_str);
    src += start_match_pos + find_str_len;
    strncat(result, src, tail_len);
    return result;
}

}