#pragma once
#include <mutex>
#include "host_channel.h"
#include "mesh_page_bridge.h"
#include "include/cef_parser.h"

// Document-owned adapter over the existing channel queues and control decoder.
// This object is native-only; no channel URL, token or client handle enters JS.
class HostPageChannel {
 public:
  explicit HostPageChannel(channel::Server& server) : server_(server) {}
  ~HostPageChannel() { server_.closePage(client_); }
  void drainRetired() {
    std::lock_guard lock(mutex_);
    if (current_ && !current_->load()) { server_.closePage(client_); client_.reset(); }
  }
  meshpage::Reply exchange(const nlohmann::json& request, meshpage::BrowserBridge::Current current) {
    meshpage::Reply reply;
    if (request.value("clear", false)) {
      std::lock_guard lock(mutex_);
      if (current_ == current) { server_.closePage(client_); client_.reset(); }
      reply.status = 200; reply.body.resize(4); return reply;
    }
    if (!*current || !request.contains("frames") || !request["frames"].is_array() || request["frames"].size() > 8) return reply;
    std::vector<std::vector<uint8_t>> incoming;
    for (const auto& value : request["frames"]) {
      if (!value.is_string() || value.get_ref<const std::string&>().size() > 22000) return reply;
      auto binary = CefBase64Decode(value.get<std::string>());
      if (!binary || binary->GetSize() > channel::kDebugMaxPayload + sizeof(channel::Header)) return reply;
      incoming.emplace_back(binary->GetSize()); binary->GetData(incoming.back().data(), incoming.back().size(), 0);
    }
    std::shared_ptr<channel::Server::Client> client;
    { std::lock_guard lock(mutex_);
      if (current_ != current) { server_.closePage(client_); client_.reset(); current_ = current; }
      if (!client_) client_ = server_.openPage(); client = client_;
    }
    const bool waiting = request.value("wait", false);
    if (waiting) server_.waitPage(client, *current);
    if (!*current) return reply;
    const auto frames = server_.pageExchange(client, incoming, waiting, request.value("seed", false));
    reply.status = 200;
    const auto number = [&](uint32_t value) { const auto at = reply.body.size(); reply.body.resize(at + 4); memcpy(reply.body.data() + at, &value, 4); };
    number(uint32_t(frames.size()));
    for (const auto& frame : frames) { number(uint32_t(frame.size())); reply.body.insert(reply.body.end(), frame.begin(), frame.end()); }
    return reply;
  }
 private:
  channel::Server& server_;
  std::mutex mutex_;
  std::shared_ptr<channel::Server::Client> client_;
  meshpage::BrowserBridge::Current current_;
};
