#include "extract_topic.h"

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
    return NULL;
}
