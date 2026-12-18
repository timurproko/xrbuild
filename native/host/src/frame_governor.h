#pragma once
// Input-first page frame-rate governor. A camera tracker and the page share one GPU: when the page
// renders at 60 fps with little GPU time to spare, every inference queues behind render frames and tracking
// falls (measured: the same 10 ms render gave 31 Hz tracking at 60 fps and 59 Hz at 30 fps). The governor
// trades page frames for tracking: it steps the page's windowless frame rate down a ladder while tracking
// stays slow, and back up one level at a time when the tracker has headroom. The presenter is not involved:
// it keeps presenting every vsync with current eye poses.
//
// Inputs are the tracker's per-frame inference durations (hand_timing_v1). Pure logic with injected time,
// so tests drive it with recorded traces. inference() may be called from any thread; tick() from one.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <deque>
#include <mutex>
#include <string>

namespace framegov {

inline constexpr int kLadder[] = {60, 45, 30, 20};
inline constexpr int kLevels = (int)(sizeof(kLadder) / sizeof(kLadder[0]));

struct Config {
  double minHz = 55;                // tracking below this is slow
  double minLiveHz = 10;            // fewer results per second is a stalled or absent tracker, not a slow one
  double busyFraction = 0.5;        // slow tracking counts only while inference fills this share of each second
  double slowMs = 1000;             // slow for this long before a step down
  double settleMs = 1500;           // after a change the one-second rate window still holds the old rate
  double headroomMs = 3000;         // headroom for this long before a step up
  double headroomInferenceMs = 10;  // mean inference time that predicts the higher level will hold (idle GPU: 6-8 ms)
  double idleRestoreMs = 3000;      // no inference results this long: the tracker is gone, restore the top rate
  double flapWindowMs = 15000;      // a step down this soon after a step up doubles the next hold
  double maxHeadroomMs = 48000;
  double calmMs = 60000;            // this long without a change forgets the doubled hold
};

struct Change {
  int fromFps = 0, toFps = 0;
  std::string text;  // for the log and the Debug Session card
};

class Governor {
 public:
  explicit Governor(Config config = {}) : cfg_(config), hold_(config.headroomMs) {}

  void inference(double nowMs, double durationMs) {
    if (!std::isfinite(durationMs) || durationMs < 0) return;
    std::lock_guard<std::mutex> lock(mutex_);
    if (events_.empty() && (lastEventMs_ < 0 || nowMs - lastEventMs_ > cfg_.idleRestoreMs)) seenSince_ = nowMs;
    events_.push_back({nowMs, durationMs});
    lastEventMs_ = nowMs;
  }

  // Called every host loop turn. True when the page rate should change to out->toFps.
  bool tick(double nowMs, Change* out) {
    std::lock_guard<std::mutex> lock(mutex_);
    while (!events_.empty() && events_.front().at <= nowMs - 1000) events_.pop_front();
    if (lastEventMs_ < 0) return false;
    if (nowMs - lastEventMs_ > cfg_.idleRestoreMs) {
      slowSince_ = headSince_ = -1;
      if (level_ == 0) return false;
      return change(nowMs, 0, "tracker idle", 0, 0, out);
    }
    if (nowMs < settleUntil_ || nowMs - seenSince_ < 1000) return false;
    const double rate = (double)events_.size();
    double sum = 0;
    for (const auto& e : events_) sum += e.ms;
    const double mean = events_.empty() ? 0 : sum / events_.size();
    const double busy = rate * mean / 1000.0;
    if (lastChangeMs_ >= 0 && nowMs - lastChangeMs_ >= cfg_.calmMs) hold_ = cfg_.headroomMs;

    const bool slow = rate < cfg_.minHz && rate >= cfg_.minLiveHz && busy >= cfg_.busyFraction;
    slowSince_ = slow ? (slowSince_ < 0 ? nowMs : slowSince_) : -1;
    if (slow && nowMs - slowSince_ >= cfg_.slowMs && level_ < kLevels - 1) {
      if (lastUpMs_ >= 0 && nowMs - lastUpMs_ < cfg_.flapWindowMs) hold_ = (std::min)(hold_ * 2, cfg_.maxHeadroomMs);
      return change(nowMs, level_ + 1, "tracking slow", rate, mean, out);
    }
    // Short inference means the GPU is not what limits tracking: a 30 fps camera is at 30 Hz with headroom.
    const bool headroom = mean <= cfg_.headroomInferenceMs;
    headSince_ = headroom && level_ > 0 ? (headSince_ < 0 ? nowMs : headSince_) : -1;
    if (headSince_ >= 0 && nowMs - headSince_ >= hold_) {
      lastUpMs_ = nowMs;
      return change(nowMs, level_ - 1, "headroom", rate, mean, out);
    }
    return false;
  }

  int fps() const { std::lock_guard<std::mutex> lock(mutex_); return kLadder[level_]; }
  // The Debug Session card's governor line: the cap and the last change.
  std::string describe() const {
    std::lock_guard<std::mutex> lock(mutex_);
    char head[32];
    snprintf(head, sizeof(head), "%d fps", kLadder[level_]);
    return lastText_.empty() ? std::string(head) + (lastEventMs_ < 0 ? ", no tracker" : ", steady") : std::string(head) + ", " + lastText_;
  }

 private:
  struct Event { double at, ms; };
  bool change(double nowMs, int level, const char* why, double rate, double mean, Change* out) {
    const int from = kLadder[level_];
    level_ = level;
    lastChangeMs_ = nowMs;
    settleUntil_ = nowMs + cfg_.settleMs;
    slowSince_ = headSince_ = -1;
    char text[160];
    if (rate > 0) snprintf(text, sizeof(text), "%d -> %d fps (%s: tracking %.0f Hz, inference %.1f ms)", from, kLadder[level], why, rate, mean);
    else snprintf(text, sizeof(text), "%d -> %d fps (%s)", from, kLadder[level], why);
    lastText_ = text;
    if (out) *out = {from, kLadder[level], text};
    return true;
  }

  Config cfg_;
  mutable std::mutex mutex_;
  std::deque<Event> events_;
  double lastEventMs_ = -1, seenSince_ = 0, settleUntil_ = 0, slowSince_ = -1, headSince_ = -1, lastUpMs_ = -1, lastChangeMs_ = -1, hold_;
  int level_ = 0;
  std::string lastText_;
};

}  // namespace framegov
