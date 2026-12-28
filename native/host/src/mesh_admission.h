#pragma once
#include <cstdint>
#include <string>
#include <algorithm>
#include "json_util.h"

namespace meshpage {
inline bool hexId(const std::string& value) {
  return value.size() == 64 && value.find_first_not_of("0123456789abcdef") == std::string::npos;
}
inline bool safeAddress(const std::string& url) {
  if (url.size() > 4096 || url.rfind("https://", 0) != 0) return false;
  for (size_t i = 0; i < url.size(); ++i) {
    const auto c = static_cast<unsigned char>(url[i]);
    if (c <= 32 || c == 127 || c == '\\') return false;
    if (c == '%') {
      if (i + 2 >= url.size()) return false;
      auto digit = [](char n) { if (n >= '0' && n <= '9') return n - '0'; if (n >= 'A' && n <= 'F') return n - 'A' + 10; if (n >= 'a' && n <= 'f') return n - 'a' + 10; return -1; };
      const int a = digit(url[i + 1]), b = digit(url[i + 2]); if (a < 0 || b < 0) return false;
      const int n = a * 16 + b;
      if (n < 32 || n == 127 || n == '%' || n == '.' || n == '/' || n == '\\') return false;
      i += 2;
    }
  }
  return true;
}
struct Policy {
  std::string url, origin, route, appId;
  static Policy read(const nlohmann::json& j, const std::string& launch) noexcept {
    try {
      if (!j.is_object() || j.size() != 6 || j.at("version") != 1 || j.at("mode") != "published") return {};
      Policy p{j.at("url"), j.at("origin"), j.at("route"), j.at("appId")};
      const auto slash = p.url.find('/', 8);
      if (!hexId(p.appId) || !safeAddress(p.url) || p.url != launch || slash == std::string::npos
        || p.origin != p.url.substr(0, slash) || p.route != p.url.substr(slash) || p.origin.size() <= 8
        || p.origin.find_first_of("@?#", 8) != std::string::npos) return {};
      const auto end = p.route.find_first_of("?#"); const auto path = p.route.substr(0, end);
      if (path.find("/../") != std::string::npos || path.find("/./") != std::string::npos || path.ends_with("/..") || path.ends_with("/.")) return {};
      return p;
    } catch (...) { return {}; }
  }
  explicit operator bool() const { return !url.empty(); }
};

// UI-thread-owned authority. Actual browser/frame/URL values are supplied by CEF,
// never by the page. A retired document cannot re-register without a new load.
class Admission {
 public:
  explicit Admission(Policy p) : policy(std::move(p)) {}
  const Policy policy;
  void bind(int browser, const std::string& frame) { if (!browser_) { browser_ = browser; frame_ = frame; } }
  void retire() { ++generation_; available_ = false; issued_ = false; streaming_ = false; token_.clear(); nonce_.clear(); epoch_.clear(); sequence_ = -1; }
  void loaded(int browser, const std::string& frame, const std::string& url) {
    retire(); frame_ = frame; available_ = browser == browser_ && url == policy.url;
  }
  bool actual(int browser, const std::string& frame, const std::string& url) const {
    return available_ && browser == browser_ && frame == frame_ && url == policy.url;
  }
  bool issue(int browser, const std::string& frame, const std::string& url, const std::string& nonce, const std::string& token) {
    if (!actual(browser, frame, url) || issued_ || !hexId(nonce) || !hexId(token)) return false;
    issued_ = true; nonce_ = nonce; token_ = token; return true;
  }
  bool accepts(int browser, const std::string& frame, const std::string& url, const std::string& nonce, const std::string& token) const {
    return actual(browser, frame, url) && issued_ && nonce == nonce_ && token == token_;
  }
  bool request(int browser, const std::string& frame, const std::string& url, const std::string& nonce, const std::string& token,
               int64_t sequence, const std::string& route, const std::string& epoch) {
    if (!accepts(browser, frame, url, nonce, token) || sequence < 0 || sequence <= sequence_ || sequence > 9007199254740991LL
      || epoch.empty() || epoch.size() > 80 || epoch.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-") != std::string::npos) return false;
    if (route == "/channel") { sequence_ = sequence; return true; }
    if (route == "/connect") {
      if (streaming_ || (!epoch_.empty() && epoch != epoch_)) return false;
      epoch_ = epoch;
    } else {
      if (route != "/frame" || epoch != epoch_) return false;
      streaming_ = true;
    }
    sequence_ = sequence; return true;
  }
  uint64_t generation() const { return generation_; }
 private:
  int browser_ = 0;
  std::string frame_, nonce_, token_, epoch_;
  int64_t sequence_ = -1;
  uint64_t generation_ = 0;
  bool available_ = false, issued_ = false, streaming_ = false;
};
}  // namespace meshpage
