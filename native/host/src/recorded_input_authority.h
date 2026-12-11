#pragma once
// Core-configured policy only. The ordered native lane instantiates this; no package/URL grant.
#include <algorithm>
#include <cstdint>
#include <functional>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace recordedinput {
struct Route {
  std::string url, appId, surfaceId;
  std::vector<std::string> enabledKinds;
};
struct DocumentGrant {
  std::string runEpoch;
  std::uint64_t generation = 0;
  int browser = 0;
  std::string frame;
  Route route;
  std::string nonce;  // Private native/context binding, never URL, clip, descriptor or log data.
};
class DocumentAuthority {
 public:
  // The managed lane MUST supply a fresh cryptographic nonce factory, not a document counter.
  DocumentAuthority(std::string runEpoch, std::vector<Route> routes, std::function<std::string()> nonceFactory)
      : run_(std::move(runEpoch)), routes_(std::move(routes)), nonceFactory_(std::move(nonceFactory)) {
    if (!token(run_) || routes_.empty() || routes_.size() > 32 || !nonceFactory_) throw std::invalid_argument("invalid-managed-run");
    std::vector<std::string> urls;
    for (const auto& r : routes_) {
      if (r.url.empty() || r.url.size() > 8192 || !token(r.appId) || !token(r.surfaceId)
          || r.enabledKinds.size() > 32 || std::find(urls.begin(), urls.end(), r.url) != urls.end()
          || !std::all_of(r.enabledKinds.begin(), r.enabledKinds.end(), token)) throw std::invalid_argument("invalid-managed-route");
      urls.push_back(r.url);
    }
  }
  // Trusted core may approve one exact next document after retiring the previous authority.
  // Keep the immutable root plus at most one current child/return URL, not an unbounded URL cache.
  bool approveNextDocument(Route route) {
    if (closed_ || current_) return false;
    if (route.url == routes_.front().url) {
      const auto& root = routes_.front();
      return route.appId == root.appId && route.surfaceId == root.surfaceId && route.enabledKinds == root.enabledKinds;
    }
    try { DocumentAuthority checked(run_, {routes_.front(), route}, nonceFactory_); } catch (...) { return false; }
    routes_.resize(1); routes_.push_back(std::move(route)); return true;
  }
  // Called only with real CEF callback identities, never message payload browser/frame claims.
  void bind(int browser) { if (browser_ == 0 && browser > 0) browser_ = browser; }
  void loaded(int browser, const std::string& frame, bool main, const std::string& url) {
    if (!owns(browser, main) || frame.empty()) return;
    retire();
    if (++generation_ > 9007199254740991ULL) return;
    const auto route = std::find_if(routes_.begin(), routes_.end(), [&](const Route& r) { return r.url == url; });
    if (route == routes_.end()) return;
    std::string nonce;
    try { nonce = nonceFactory_(); } catch (...) { return; }
    if (!token(nonce) || nonce == lastNonce_) return;
    lastNonce_ = nonce;
    current_ = DocumentGrant{run_, generation_, browser_, frame, *route, std::move(nonce)};
    if (onGrant) onGrant(*current_);
  }
  void beforeBrowse(int browser, bool main) { if (owns(browser, main)) retire(); }
  void address(int browser, const std::string& frame, bool main, const std::string& url) {
    if (owns(browser, main) && current_ && current_->frame == frame && current_->route.url != url) retire();
  }
  // A context-release receipt must carry that exact context's generation, not just its URL.
  void contextLost(int browser, const std::string& frame, bool main, std::uint64_t generation, const std::string& nonce) {
    if (owns(browser, main) && current_ && current_->frame == frame && current_->generation == generation && current_->nonce == nonce) retire();
  }
  void rendererLost(int browser) { if (browser == browser_) retire(); }
  void close(int browser) { if (browser == browser_) { retire(); browser_ = 0; closed_ = true; } }
  void retire() { auto old = std::move(current_); current_.reset(); if (old && onRetire) onRetire(*old); }
  bool accepts(int browser, const std::string& frame, bool main, const std::string& currentUrl,
               const std::string& runEpoch, std::uint64_t generation, const std::string& nonce) const {
    return owns(browser, main) && current_ && current_->frame == frame && current_->route.url == currentUrl
        && runEpoch == run_ && current_->generation == generation && current_->nonce == nonce;
  }
  const std::optional<DocumentGrant>& current() const { return current_; }
  std::function<void(const DocumentGrant&)> onGrant, onRetire;
 private:
  static bool token(const std::string& value) {
    return !value.empty() && value.size() <= 160 && std::all_of(value.begin(), value.end(), [](unsigned char c) { return c >= 32 && c != 127; });
  }
  bool owns(int browser, bool main) const { return !closed_ && browser_ > 0 && browser == browser_ && main; }
  std::string run_;
  std::vector<Route> routes_;
  std::function<std::string()> nonceFactory_;
  std::string lastNonce_;
  int browser_ = 0;
  bool closed_ = false;
  std::uint64_t generation_ = 0;
  std::optional<DocumentGrant> current_;
};
}  // namespace recordedinput
