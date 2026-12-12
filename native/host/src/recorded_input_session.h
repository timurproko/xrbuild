#pragma once
#include "host_channel.h"
#include "recorded_input_lane.h"
#include <nlohmann/json.hpp>
#include <array>

namespace recordedinput {
using Json = nlohmann::json;
// Clears the ambient credential even for unsupported/sub-process launches.
Json environment();
Json parseLaneJson(const std::string&);
std::vector<uint8_t> laneMac(const std::string& token, const std::string& prefix, const uint8_t* bytes, size_t size);
class Session {
 public:
  explicit Session(Json bootstrap);
  ~Session();
  bool start();
  void close();
  void fail();
  std::string url() const { return socket_.url(); }
  bool active() const { return !closed_; }
  bool publish(Json packet);
  bool pending(uint64_t id);
  void finish(uint64_t id);
  void dispatched();
  const Json& bootstrap() const { return bootstrap_; }
  std::function<void(Json)> onPacket; // bounded UI dispatch, not consumer application
  std::function<void()> onLost;
 private:
  void receive(const uint8_t*, size_t);
  std::vector<uint8_t> next();
  Json bootstrap_;
  channel::Server socket_;
  std::atomic<bool> closed_{false};
  std::mutex mutex_;
  Transactions transactions_;
  OrderedReplies replies_;
  uint64_t received_ = 0;
  uint32_t sequence_ = 0;
  size_t dispatched_ = 0;
};
} // namespace recordedinput
