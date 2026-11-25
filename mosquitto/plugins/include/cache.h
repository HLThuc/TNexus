#include <lru/lru_cache.hpp>

#include <chrono>
#include <iostream>
#include <optional>
#include <string>
#include <thread>
#include <memory>
using namespace std::chrono_literals;

namespace {

void show(const char* label, const std::optional<bool>& value) {
    std::cout << "  " << label << (value ? (*value ? "true" : "false") : std::string("<expired or missing>")) << "\n";
}

}  // namespace

using Cache = lru::LRUCache<std::string, bool>;
class AuthCache {
private:
    Cache cache;

public:
    explicit AuthCache(
        std::size_t capacity,
        std::chrono::milliseconds ttl
    ) : cache(capacity, ttl) {}

    std::optional<bool> get(const std::string& client_id) {
        if (client_id.empty()) return false;
        return cache.get(client_id);
    }

    void set(const std::string& client_id, bool auth_valid) {
        if (client_id.empty()) return;
        cache.put(client_id, auth_valid);
    }
};

class AclCache {
private:
    Cache cache;

    static std::string make_key(
        const std::string& client_id,
        int access_type,
        const std::string& topic
    ) {
        return client_id + ":" +
               std::to_string(access_type) + ":" + topic;
    }

public:
    explicit AclCache(
        std::size_t capacity,
        std::chrono::milliseconds ttl
    ) : cache(capacity, ttl) {}

    std::optional<bool> get(
        const std::string& client_id,
        int access_type,
        const std::string& topic
    ) {
        if (client_id.empty() || topic.empty()) return false;
        return cache.get(make_key(client_id, access_type, topic));
    }

    void set(
        const std::string& client_id,
        int access_type,
        const std::string& topic,
        bool acl_valid
    ) {
        if (client_id.empty() || topic.empty()) return;
        cache.put(make_key(client_id, access_type, topic), acl_valid);
    }
};

int main() {
    AuthCache auth_cache(2000, std::chrono::milliseconds{3000});
    AclCache acl_cache(2000, std::chrono::milliseconds{3000});
    for (int i = 0; i < 5; ++i) {
        std::optional<bool> valAuth = auth_cache.get("id1");
        std::optional<bool> valAcl = acl_cache.get("abc", 1, "xyz");
        std::optional<bool> valAcl2 = acl_cache.get("abc2", 1, "xyz");
        show("auth: ", valAuth);
        show("acl: ", valAcl);
        show("acl2: ", valAcl2);
        if (valAuth == std::nullopt) auth_cache.set("id1", false);
        if (valAcl2 == std::nullopt) acl_cache.set("abc2", 1, "xyz", true);
        std::this_thread::sleep_for(1s);
    }
    return 0;
}
