#pragma once
// Numeric-only, fixed-capacity diagnostic. Producers never wait for the drain.
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <locale>
#include <memory>
#include <mutex>
#include <thread>
#include <vector>

#include "xrb_plugin.h"

namespace handtimeline {
// On disk: [kind, a, b, c, d, qpcMs, endOrTargetMs]. See docs/debug.md.
enum Kind : uint32_t { paint = 1, copy, complete, present, sync, camera, member, inference, raw, wire, admit, draw, sample, anchor, direct, pageIpc, limit };
struct Event { Kind kind; uint32_t a, b, c, d; double at, end = 0; };
constexpr size_t capacity = 65536;
constexpr auto duration = std::chrono::seconds(60);

class Buffer {
 public:
  explicit Buffer(size_t max = capacity) : max_(max) { records_.reserve(max); }
  bool active() const { return active_.load(std::memory_order_relaxed); }
  void drop(Kind kind) { ++drops_[kind]; }
  void put(Event e) noexcept {
    if (!active()) return;
    if (!std::isfinite(e.at) || !std::isfinite(e.end) || e.at < 0 || e.end < 0) { drop(e.kind); return; }
    std::unique_lock lock(gate_, std::try_to_lock);
    if (!lock.owns_lock()) { if (active()) drop(e.kind); return; }
    if (!active()) return;
    if (records_.size() == max_) { drop(e.kind); return; }
    records_.push_back(e);
  }
  std::vector<Event> finish() {
    active_ = false;
    std::lock_guard lock(gate_);
    return std::move(records_);
  }
  uint32_t drops(Kind kind) const { return drops_[kind].load(); }
 private:
  std::atomic<bool> active_{true};
  std::mutex gate_;
  std::array<std::atomic<uint32_t>, limit> drops_{};
  size_t max_;
  std::vector<Event> records_;
};

inline void providerTiming(Buffer& buffer, uint32_t source, const XrbHandTimingV1& e) noexcept {
  switch (e.kind) {
    case XRB_HAND_TIMING_CAMERA:
      if (e.camera < 32 && e.frame_id) buffer.put({camera, source, e.camera, e.frame_id, 0, e.time_ms});
      else buffer.drop(camera);
      break;
    case XRB_HAND_TIMING_MEMBER:
      if (e.camera < 32 && e.frame_id && e.set_id) buffer.put({member, source, e.set_id, e.camera, e.frame_id, e.time_ms});
      else buffer.drop(member);
      break;
    case XRB_HAND_TIMING_INFERENCE:
      if (e.set_id && e.end_ms >= e.time_ms) buffer.put({inference, source, e.set_id, 0, 0, e.time_ms, e.end_ms});
      else buffer.drop(inference);
      break;
  }
}

// The current texture may contain pixels from multiple paints after an overlap copy.
struct ImageCopy {
  uint32_t id = 0;
  bool whole = false;
  static ImageCopy submitted(uint32_t id, unsigned sourceW, unsigned sourceH, unsigned pageW, unsigned pageH) {
    return {id, sourceW >= pageW && sourceH >= pageH};
  }
};

// DXGI returns a count, not the ID of the most recent attempted Present.
class PresentMatches {
 public:
  void present(uint32_t count, uint32_t id) {
    if (count <= latest_) return;
    latest_ = count;
    entries_[count % entries_.size()] = {count, id};
  }
  uint32_t take(uint32_t count) {
    auto& e = entries_[count % entries_.size()];
    if (!count || e.count != count) return 0;
    const auto id = e.id;
    e = {};
    return id;
  }
  void disjoint() { entries_.fill({}); }
 private:
  struct Entry { uint32_t count = 0, id = 0; };
  std::array<Entry, 128> entries_{};
  uint32_t latest_ = 0;
};

class Trace : public Buffer {
 public:
  Trace(std::filesystem::path destination, double (*clock)(), double start) : start_(start), worker_([this, destination = std::move(destination), clock] {
    const auto ms = std::chrono::steady_clock::now() + duration;
    {
      std::unique_lock lock(stopMutex_);
      stop_.wait_until(lock, ms, [this] { return stopping_; });
    }
    const auto records = Buffer::finish();
    const double end = clock();
    // All serialization and file writes are off the producer and present paths.
    try {
      auto partial = destination; partial += L".partial";
      std::ofstream out(partial, std::ios::binary | std::ios::trunc);
      out.imbue(std::locale::classic());
      out << std::setprecision(17) << "{\"version\":1,\"drawToPaint\":false,\"startQpcMs\":" << start_ << ",\"endQpcMs\":" << end << ",\"drops\":[";
      for (uint32_t i = 1; i < limit; ++i) out << (i == 1 ? "" : ",") << drops(static_cast<Kind>(i));
      out << "],\"events\":[\n";
      bool first = true;
      for (const Event& e : records) {
        out << (first ? "" : ",\n") << '[' << e.kind << ',' << e.a << ',' << e.b << ',' << e.c << ',' << e.d << ',' << e.at << ',' << e.end << ']';
        first = false;
      }
      out << "\n]}\n";
      out.close();
      if (out) std::filesystem::rename(partial, destination);
    } catch (...) { /* Diagnostics do not gate the app. No completed artifact is advertised. */ }
  }) {}
  ~Trace() {
    { std::lock_guard lock(stopMutex_); stopping_ = true; }
    stop_.notify_one();
    worker_.join();
  }
  double deadline() const { return start_ + std::chrono::duration<double, std::milli>(duration).count(); }
 private:
  double start_;
  std::mutex stopMutex_;
  std::condition_variable stop_;
  bool stopping_ = false;
  std::thread worker_;
};
} // namespace handtimeline
