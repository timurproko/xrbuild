#pragma once
// Input-first page frame-rate governor. A camera tracker and the page share one GPU: when the page
// renders at 60 fps with little GPU time to spare, every inference queues behind render frames and tracking
// falls (measured: the same 10 ms render gave 31 Hz tracking at 60 fps and 59 Hz at 30 fps). The governor
// trades page frames for tracking: it steps the page's windowless frame rate down a ladder while tracking
// stays slow, and back up one level at a time when the tracker has headroom. The presenter is not involved:
// it keeps presenting every vsync with current eye poses.
//
// Inputs are each tracker's per-frame inference durations (hand_timing_v1). Pure logic with injected time,
// so tests drive it with recorded traces. inference() may be called from any thread; tick() from one.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <deque>
#include <map>
#include <mutex>
#include <string>

namespace framegov {

inline constexpr int kLadder[] = {60, 45, 30, 20};
inline constexpr int kLevels = (int)(sizeof(kLadder) / sizeof(kLadder[0]));

struct Config {
  double minHz = 55;                // tracking below this is slow
  double minLiveCount = 2;          // fewer completions in a second: a stalled or absent tracker, not a slow one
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

  // One finished inference of input `source`. Each input has its own rate and inference window, so one
  // healthy tracker never hides another's slowdown.
  void inference(uint32_t source, double nowMs, double durationMs) {
    if (!std::isfinite(durationMs) || durationMs < 0) return;
    std::lock_guard<std::mutex> lock(mutex_);
    Source& s = sources_[source];
    if (s.events.empty() && (s.lastEventMs < 0 || nowMs - s.lastEventMs > cfg_.idleRestoreMs)) s.seenSince = nowMs;
    s.events.push_back({nowMs, durationMs});
    s.lastEventMs = nowMs;
    anyEvent_ = true;
  }

  // Called every host loop turn. True when the page rate should change to out->toFps.
  bool tick(double nowMs, Change* out) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!anyEvent_) return false;
    bool live = false, slow = false, headroom = true, judged = false;
    double slowRate = 0, slowMean = 0;
    uint32_t slowSource = 0;
    for (auto& [id, s] : sources_) {
      while (!s.events.empty() && s.events.front().at <= nowMs - 1000) s.events.pop_front();
      if (nowMs - s.lastEventMs > cfg_.idleRestoreMs) { s.slowSince = -1; continue; }
      live = true;
      if (s.events.empty() || nowMs - s.seenSince < 1000) continue;  // the one-second window is not full yet
      const double rate = (double)s.events.size();
      double sum = 0;
      for (const auto& e : s.events) sum += e.ms;
      const double mean = sum / s.events.size(), busy = rate * mean / 1000.0;
      // Completions that keep arriving with inference filling the second are a slow tracker, however few there
      // are; a stall or an idle tracker leaves the second mostly empty.
      const bool isSlow = rate < cfg_.minHz && rate >= cfg_.minLiveCount && busy >= cfg_.busyFraction;
      // The rate window still holds the old page rate during the settle, so it cannot start the slow hold.
      s.slowSince = isSlow && nowMs >= settleUntil_ ? (s.slowSince < 0 ? nowMs : s.slowSince) : -1;
      judged = true;
      if (isSlow && nowMs - s.slowSince >= cfg_.slowMs && (!slow || rate < slowRate)) slow = true, slowRate = rate, slowMean = mean, slowSource = id;
      // Short inference means the GPU is not what limits tracking: a 30 fps camera is at 30 Hz with headroom.
      if (mean > cfg_.headroomInferenceMs || isSlow) headroom = false;
    }
    if (!live) {
      headSince_ = -1;
      return level_ == 0 ? false : change(nowMs, 0, "tracker idle", 0, 0, -1, out);
    }
    // A dropout leaves nothing to judge; headroom has to be continuous, so a resumed tracker starts a fresh hold.
    if (!judged) headSince_ = -1;
    if (nowMs < settleUntil_ || !judged) return false;
    if (lastChangeMs_ >= 0 && nowMs - lastChangeMs_ >= cfg_.calmMs) hold_ = cfg_.headroomMs;
    if (slow && level_ < kLevels - 1) {
      if (lastUpMs_ >= 0 && nowMs - lastUpMs_ < cfg_.flapWindowMs) hold_ = (std::min)(hold_ * 2, cfg_.maxHeadroomMs);
      return change(nowMs, level_ + 1, "tracking slow", slowRate, slowMean, sources_.size() > 1 ? (int)slowSource : -1, out);
    }
    headSince_ = headroom && level_ > 0 ? (headSince_ < 0 ? nowMs : headSince_) : -1;
    if (headSince_ >= 0 && nowMs - headSince_ >= hold_) {
      lastUpMs_ = nowMs;
      return change(nowMs, level_ - 1, "headroom", 0, 0, -1, out);
    }
    return false;
  }

  int fps() const { std::lock_guard<std::mutex> lock(mutex_); return kLadder[level_]; }
  // The Debug Session card's governor line: the cap and the last change.
  std::string describe() const {
    std::lock_guard<std::mutex> lock(mutex_);
    char head[32];
    snprintf(head, sizeof(head), "%d fps", kLadder[level_]);
    return lastText_.empty() ? std::string(head) + (!anyEvent_ ? ", no tracker" : ", steady") : std::string(head) + ", " + lastText_;
  }

 private:
  struct Event { double at, ms; };
  struct Source { std::deque<Event> events; double lastEventMs = -1, seenSince = 0, slowSince = -1; };
  bool change(double nowMs, int level, const char* why, double rate, double mean, int source, Change* out) {
    const int from = kLadder[level_];
    level_ = level;
    lastChangeMs_ = nowMs;
    settleUntil_ = nowMs + cfg_.settleMs;
    headSince_ = -1;
    for (auto& entry : sources_) entry.second.slowSince = -1;
    char text[200], who[24] = "";
    if (source >= 0) snprintf(who, sizeof(who), ", input %d", source);
    if (rate > 0) snprintf(text, sizeof(text), "%d -> %d fps (%s: tracking %.0f Hz, inference %.1f ms%s)", from, kLadder[level], why, rate, mean, who);
    else snprintf(text, sizeof(text), "%d -> %d fps (%s)", from, kLadder[level], why);
    lastText_ = text;
    if (out) *out = {from, kLadder[level], text};
    return true;
  }

  Config cfg_;
  mutable std::mutex mutex_;
  std::map<uint32_t, Source> sources_;
  bool anyEvent_ = false;
  double settleUntil_ = 0, headSince_ = -1, lastUpMs_ = -1, lastChangeMs_ = -1, hold_;
  int level_ = 0;
  std::string lastText_;
};

}  // namespace framegov
