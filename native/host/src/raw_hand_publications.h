#pragma once
// Passive native publication evidence. No acquisition API, storage or renderer dependency.
#include "host_channel.h"
#include <nlohmann/json.hpp>
#include <array>
#include <atomic>
#include <cmath>
#include <cstring>
#include <memory>
#include <mutex>

namespace rawhands {
using Json = nlohmann::json;
constexpr size_t kSlots = 64, kSources = 32, kHands = 255;
enum class End : int { none, sourceRetired, overflow, contention, transportLost, clockInvalid, sequenceExhausted };
inline const char* reason(End e) {
  switch (e) {
    case End::sourceRetired: return "source-retired";
    case End::overflow: case End::contention: return "observation-overflow";
    case End::clockInvalid: return "clock-invalid";
    case End::sequenceExhausted: return "sequence-exhausted";
    default: return "transport-lost";
  }
}
struct Record {
  uint32_t source = 0, size = 0, count = 0, capabilities = 0;
  uint64_t sequence = 0, throughSequence = 0;
  double capture = 0, published = 0;
  float hz = 0;
  const char* gap = nullptr;
  int joint = -1;
  std::array<XrbHand, kHands> hands{};
};
struct Frontier {
  uint32_t request = 0;
  std::array<uint64_t, kSources> sequences{};
};
enum class Next { empty, observation, frontier };
// Allocate once before providers start. Consumer serialization happens after releasing the lock.
class Collector {
 public:
  explicit Collector(size_t sources) : sources_(sources <= kSources ? sources : 0), ring_(std::make_unique<std::array<Record, kSlots>>()) {
    captures_.fill(-1);
    if (!sources_) retire(End::overflow);
  }
  void retire(End why) { End expected = End::none; end_.compare_exchange_strong(expected, why); }
  void publish(uint32_t source, const XrbHandFrame& f, double now) noexcept {
    if (end_ != End::none) return;
    std::unique_lock lock(mutex_, std::try_to_lock);
    if (!lock.owns_lock()) { retire(End::contention); return; }
    if (end_ != End::none) return;
    if (source >= sources_) { retire(End::overflow); return; }
    if (sequences_[source] >= 0xfffffffeu) { retire(End::sequenceExhausted); return; }
    if (count_ == kSlots) { missingSource_ = static_cast<int>(source); retire(End::overflow); return; }
    Record& r = (*ring_)[(head_ + count_) % kSlots];
    r.source = source; r.sequence = ++sequences_[source]; r.throughSequence = r.sequence; r.published = now;
    r.capture = 0; r.size = 0; r.count = 0; r.capabilities = 0; r.hz = 0; r.joint = -1; r.gap = nullptr;
    if (f.size < sizeof(XrbHandFrame) || f.count > kHands || (f.count && !f.hands) || (f.capabilities & ~7u) ||
        !std::isfinite(f.capture_time_ms) || f.capture_time_ms < 0 || !std::isfinite(now) || now < f.capture_time_ms ||
        !std::isfinite(f.tracking_hz) || f.tracking_hz < 0 || f.tracking_hz > 1000) r.gap = "frame-header";
    else if (f.capture_time_ms < captures_[source]) { r.gap = "capture-clock-backwards"; retire(End::clockInvalid); }
    else {
      r.capture = f.capture_time_ms; r.size = f.size; r.count = f.count; r.capabilities = f.capabilities; r.hz = f.tracking_hz;
      for (uint32_t i = 0; i < f.count && !r.gap; ++i) {
        const auto& h = f.hands[i];
        if (h.handedness < -1 || h.handedness > 1 || (h.flags & ~XRB_HAND_GRABBING)) r.gap = "hand-identity-flags";
        for (uint32_t j = 0; j < i; ++j) if (f.hands[j].id == h.id) r.gap = "hand-identity-flags";
        for (auto v : h.pinch) if (v > 1) r.gap = "pinch-flag";
        for (int j = 0; j < 84 && !r.gap; ++j) {
          if (!std::isfinite(h.keypoints[j])) { r.gap = "joint-nonfinite"; r.joint = j / 4; }
          else if (j % 4 == 3 && (h.keypoints[j] < 0 || h.keypoints[j] > channel::kMaxHandScore)) { r.gap = "confidence-range"; r.joint = j / 4; }
        }
        for (float v : h.pinch_positions) if (!std::isfinite(v)) r.gap = "pinch-position-nonfinite";
        for (float v : h.grab_position) if (!std::isfinite(v)) r.gap = "grab-position-nonfinite";
        for (float v : h.palm) if (!std::isfinite(v)) r.gap = "palm-nonfinite";
      }
      if (!r.gap) {
        if (f.count) memcpy(r.hands.data(), f.hands, f.count * sizeof(XrbHand));
        captures_[source] = f.capture_time_ms;
      }
    }
    if (r.gap && count_ && (!frontier_.request || count_ > beforeFrontier_)) {
      auto& previous = (*ring_)[(head_ + count_ - 1) % kSlots];
      if (previous.source == r.source && previous.gap == r.gap && previous.throughSequence + 1 == r.sequence) {
        previous.throughSequence = r.sequence; return;
      }
    }
    ++count_;
  }
  Next next(Record& out, Frontier& receipt, uint32_t request = 0) {
    std::lock_guard lock(mutex_);
    // Capture the tail in the ordinary reader's critical section. New callbacks may append,
    // but neither a full pose ring nor sustained input can postpone the receipt behind them.
    if (request && !frontier_.request && end_ == End::none) {
      frontier_ = {request, sequences_}; beforeFrontier_ = count_;
    }
    if (frontier_.request && !beforeFrontier_) {
      receipt = frontier_; frontier_.request = 0;
      if (end_ == End::none) return Next::frontier;
    }
    if (!count_) return Next::empty;
    const auto& r = (*ring_)[head_];
    // Do not copy unused hands, and never serialize while holding the callback admission lock.
    memcpy(&out, &r, offsetof(Record, hands));
    if (!r.gap && r.count) memcpy(out.hands.data(), r.hands.data(), r.count * sizeof(XrbHand));
    head_ = (head_ + 1) % kSlots; --count_;
    if (beforeFrontier_) --beforeFrontier_;
    return Next::observation;
  }
  bool pop(Record& out) { Frontier unused; return next(out, unused) == Next::observation; }
  Json terminal() {
    std::lock_guard lock(mutex_);
    if (count_ || end_ == End::none || terminalSent_) return nullptr;
    terminalSent_ = true;
    Json last = Json::array(); for (size_t i = 0; i < sources_; ++i) last.push_back(sequences_[i]);
    return {{"kind", "terminal"}, {"reason", reason(end_)}, {"lastSequences", last},
      {"missingSource", end_ == End::overflow ? Json(missingSource_) : Json(nullptr)},
      {"firstMissingSequence", end_ == End::overflow && missingSource_ >= 0 ? Json(sequences_[missingSource_] + 1) : Json(nullptr)},
      {"drainComplete", end_ == End::sourceRetired}};
  }
  bool ended() const { return end_ != End::none; }
  size_t sourceCount() const { return sources_; }
#ifdef APP_RAW_HAND_TEST
  template<class F> void holdAdmissionForTest(F f) { std::lock_guard lock(mutex_); f(); }
#endif
 private:
  size_t sources_, head_ = 0, count_ = 0;
  std::unique_ptr<std::array<Record, kSlots>> ring_;
  std::array<uint64_t, kSources> sequences_{};
  std::array<double, kSources> captures_{};
  Frontier frontier_;
  size_t beforeFrontier_ = 0;
  std::mutex mutex_;
  std::atomic<End> end_{End::none};
  bool terminalSent_ = false;
  int missingSource_ = -1;
};
// Both producer adapters use this seam: borrowed evidence is owned before live code runs.
template<class Target, class Consumer> auto beforeLive(Target& target, uint32_t source, Consumer consumer) {
  return [&target, source, consumer](const XrbHandFrame& frame, auto... metadata) {
    const auto now = channel::hostTimeMs();
    target.publish(source, frame, now);
    consumer(frame, now, metadata...);
  };
}
inline bool validBootstrap(const Json& j) {
  if (!j.is_object() || !j.contains("version") || !j["version"].is_number_integer() || j["version"] != 1) return false;
  for (const char* k : {"token", "epoch"}) if (!j.contains(k) || !j[k].is_string() || j[k].get_ref<const std::string&>().size() != 64 || j[k].get_ref<const std::string&>().find_first_not_of("0123456789abcdef") != std::string::npos) return false;
  if (!j.contains("origin") || !j["origin"].is_string()) return false;
  const auto o = j["origin"].get<std::string>();
  return o.starts_with("http://127.0.0.1:") && o.size() <= 64 && o.find_first_not_of("0123456789", 17) == std::string::npos && o.size() > 17;
}
inline Json environment() {
  char value[8192]{}; DWORD size = GetEnvironmentVariableA("APP_RAW_HAND_OBSERVER", value, sizeof(value));
  SetEnvironmentVariableA("APP_RAW_HAND_OBSERVER", nullptr);
  if (!size || size >= sizeof(value)) return nullptr;
  auto j = Json::parse(value, nullptr, false);
  return validBootstrap(j) ? j : Json(nullptr);
}
class Observer {
 public:
  ~Observer() { socket_.stop(); }
  bool start(const Json& bootstrap, size_t sources) {
    if (!validBootstrap(bootstrap) || !sources || sources > kSources) return false;
    collector_ = std::make_unique<Collector>(sources); epoch_ = bootstrap["epoch"];
    socket_.sessionToken = bootstrap["token"]; socket_.sessionOrigin = bootstrap["origin"];
    socket_.sessionAuthentication = socket_.sessionToken + epoch_ + "1";
    socket_.sessionFrameType = 24;
    socket_.orderedNext = [this] { return next(); };
    socket_.onDisconnect = [this] { collector_->retire(End::transportLost); };
    socket_.onMessage = [this](const uint8_t* data, size_t size) {
      if (size == 5 && data[0] == 112) {
        uint32_t request, idle = 0; memcpy(&request, data + 1, sizeof(request));
        if (!request || !frontierRequest_.compare_exchange_strong(idle, request)) collector_->retire(End::transportLost);
        return;
      }
      if (size != 9 || data[0] != 111) { collector_->retire(End::transportLost); return; }
      double p0; memcpy(&p0, data + 1, 8);
      if (!std::isfinite(p0) || p0 < 0) { collector_->retire(End::transportLost); return; }
      const double clocks[]{p0, channel::hostTimeMs(), channel::hostTimeMs()};
      socket_.publish(static_cast<channel::MessageType>(22), clocks, sizeof(clocks));
    };
    return socket_.start();
  }
  void publish(uint32_t source, const XrbHandFrame& frame, double now) noexcept { if (collector_) collector_->publish(source, frame, now); }
  Json receipt() const { return {{"version", 1}, {"url", socket_.url()}, {"frontiers", 1}}; }
  void finish() {
    if (!collector_) return;
    collector_->retire(End::sourceRetired);
    // Teardown never waits for a plugin; give only the separate observer a bounded drain allowance.
    const auto until = GetTickCount64() + 200;
    while (socket_.clientCount() && !terminalOffered_ && GetTickCount64() < until) Sleep(2);
    socket_.stop();
  }
 private:
  std::vector<uint8_t> next() {
    Record r; Frontier frontier; Json meta;
    size_t bytes = 0;
    const auto item = collector_->next(r, frontier, frontierRequest_.load());
    if (item == Next::observation) {
      meta = {{"kind", r.gap ? "gap" : "publication"}, {"source", r.source}, {"sequence", r.sequence},
        {"captureTimeMs", r.size ? Json(r.capture) : Json(nullptr)}, {"publishTimeMs", std::isfinite(r.published) ? Json(r.published) : Json(nullptr)}};
      if (r.gap) { meta["reason"] = r.gap; meta["joint"] = r.joint; meta["throughSequence"] = r.throughSequence; }
      else { meta["frameSize"] = r.size; meta["count"] = r.count; meta["capabilities"] = r.capabilities; meta["trackingHz"] = r.hz; bytes = r.count * sizeof(XrbHand); }
    } else if (item == Next::frontier) {
      frontierRequest_ = 0;
      Json last = Json::array();
      for (size_t i = 0; i < collector_->sourceCount(); ++i) last.push_back(frontier.sequences[i]);
      meta = {{"kind", "frontier"}, {"request", frontier.request}, {"lastSequences", std::move(last)}};
    } else { meta = collector_->terminal(); if (meta.is_null()) return {}; terminalOffered_ = true; }
    meta["version"] = 1;
    const auto text = meta.dump();
    if (text.size() > 16384 || wire_ == 0xfffffffeu) { collector_->retire(End::sequenceExhausted); return {}; }
    std::vector<uint8_t> out(16 + 64 + 4 + text.size() + bytes);
    channel::Header h{static_cast<channel::MessageType>(24), 1, 0, ++wire_, channel::hostTimeMs()};
    memcpy(out.data(), &h, 16); memcpy(out.data() + 16, epoch_.data(), 64);
    uint32_t length = static_cast<uint32_t>(text.size()); memcpy(out.data() + 80, &length, 4); memcpy(out.data() + 84, text.data(), text.size());
    if (bytes) memcpy(out.data() + 84 + text.size(), r.hands.data(), bytes);
    return out;
  }
  channel::Server socket_;
  std::unique_ptr<Collector> collector_;
  std::string epoch_;
  uint32_t wire_ = 0;
  std::atomic<uint32_t> frontierRequest_{0};
  std::atomic<bool> terminalOffered_{false};
};
} // namespace rawhands
