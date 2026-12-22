#pragma once
// Host-driven page frames. With Sync render with tracking on, the browser draws a frame only when the host asks for one
// (CefBrowserHost::SendExternalBeginFrame). The pacer decides when: at the render limit's rate (60 Hz) on the host's own
// clock, like the browser's timer, or, while tracking is starved, right after each tracking pass ends, so the frame and
// the next pass do not queue on the GPU together.
// All times are on the host's monotonic millisecond clock.
#include <algorithm>
#include <cmath>
#include <deque>
#include <mutex>

namespace framepace {

// No pass for this long counts as idle tracking: frames follow the clock again.
inline constexpr double kIdleMs = 250;
// A frame may start this early against its minimum gap. The loop wakes on display slots, tracker events and timeouts, never on a precise
// timer, so a gap read a little short must not skip the whole slot.
inline constexpr double kSlackMs = 1.5;
// Rates are read over the last second, as the governor reads them.
inline constexpr double kWindowMs = 1000;
// Following a tracker only pays where the page and the tracker fight for the GPU. Where the browser's own timer already
// keeps tracking green (a frame and a pass fit one camera period), host-driven frames start later than the timer's would
// settle, and the page drops. So frames follow the clock until tracking is starved, and follow passes only while that helps.
inline constexpr double kStarvedMs = 1000;    // starved this long before following passes
inline constexpr double kTrialMs = 3000;      // following must beat its starting rate by kGainHz within this time
inline constexpr double kGainHz = 3;
inline constexpr double kBusyShare = 0.5;     // tracker busy at least this share of the time counts as starved when slow
inline constexpr double kFullHz = 58;         // tracking this fast for kFullMs: try the clock again
inline constexpr double kFullMs = 5000;
inline constexpr double kProbeBackoffMs = 30000;
inline constexpr double kMaxBackoffMs = 60000;

struct Limits {
  // Render limit: the governor's current page rate. Frames never start closer than 1000 / maxFps.
  int maxFps = 60;
  // Render target: the lowest page rate the governor allows. While following passes that are slow or stalled, a frame
  // still starts after 1000 / minFps.
  int minFps = 30;
  // Tracking target: below it, with the tracker busy, tracking counts as starved.
  int targetHz = 45;
};

struct Report {
  bool following = false;  // frames followed tracking passes at the end of this window
  double pageFps = 0, trackingHz = 0, passMs = 0;
  int passes = 0, frames = 0;
};

class Pacer {
 public:
  // The tracker thread: one tracking pass ended after `durationMs` of work.
  void passEnded(double now, double durationMs) {
    std::lock_guard lock(mutex_);
    if (!live(now)) liveSince_ = now;
    lastPass_ = now;
    pending_ = true;
    if (passes_.size() == 512) passes_.pop_front();
    passes_.push_back({now, (std::max)(0.0, durationMs)});
    ++windowPasses_;
    windowPassMs_ += (std::max)(0.0, durationMs);
  }

  // The main loop: whether a page frame starts now. `tracked` is false when the switch is off, which paces frames on the
  // clock alone. A true result starts the frame and counts it. The clock does not wait for a display slot: a display
  // slower than the page rate (a 30 Hz monitor) must not halve the page, as it does not with the browser's own timer.
  bool due(double now, bool tracked, Limits limits) {
    std::lock_guard lock(mutex_);
    clamp(&limits);
    updatedAt_ = now;
    update(now, tracked, limits);
    const double interval = 1000.0 / limits.maxFps;
    if (!following_) {
      // The clock's schedule advances by the interval, not from the moment the loop got to it, so wake-up lateness does
      // not lower the rate and a slightly early wake does not raise it.
      if (clockNext_ < 0) clockNext_ = now;
      if (now + kSlackMs < clockNext_) return false;
      clockNext_ = (std::max)(clockNext_ + interval, now - interval / 2);
      return start(now);
    }
    const double gap = lastFrame_ < 0 ? 1e9 : now - lastFrame_;
    if (gap + kSlackMs < interval) return false;
    if (!pending_ && gap + kSlackMs < 1000.0 / limits.minFps) return false;
    clockNext_ = now + interval;  // the clock resumes from the last frame if following ends
    return start(now);
  }

  // Milliseconds the loop may sleep before it must look again; a display slot or tracker pass wakes it sooner.
  double waitMs(double now, Limits limits) const {
    std::lock_guard lock(mutex_);
    clamp(&limits);
    if (!following_) return (std::max)(1.0, clockNext_ - now - kSlackMs);
    const double gap = lastFrame_ < 0 ? 1e9 : now - lastFrame_;
    const double cap = (std::max)(0.0, 1000.0 / limits.maxFps - kSlackMs - gap);
    const double deadline = (std::max)(0.0, 1000.0 / limits.minFps - kSlackMs - gap);
    return (std::max)(1.0, pending_ ? cap : (std::max)(cap, deadline));
  }

  bool following() const {
    std::lock_guard lock(mutex_);
    return following_;
  }

  // True while the pacer is about to try, or is trying, frames that follow passes: the governor should not cut the page
  // rate meanwhile, since following may make tracking green without it.
  bool tryingToFollow() const {
    std::lock_guard lock(mutex_);
    return starvedSince_ >= 0 || (following_ && updatedAt_ - since_ < kTrialMs + 500);
  }

  // Rates since the last call, or false when less than `periodMs` has passed (the first call opens the window).
  bool report(double now, double periodMs, Report* out) {
    std::lock_guard lock(mutex_);
    if (windowStart_ < 0) windowStart_ = now;
    if (now - windowStart_ < periodMs) return false;
    const double seconds = (now - windowStart_) / 1000;
    *out = {following_, windowFrames_ / seconds, windowPasses_ / seconds, windowPasses_ ? windowPassMs_ / windowPasses_ : 0, windowPasses_, windowFrames_};
    windowStart_ = now;
    windowPasses_ = windowFrames_ = 0;
    windowPassMs_ = 0;
    return true;
  }

 private:
  struct Pass { double at, ms; };

  bool start(double now) {
    lastFrame_ = now;
    pending_ = false;
    ++windowFrames_;
    return true;
  }
  static void clamp(Limits* l) {
    l->maxFps = (std::clamp)(l->maxFps, 1, 240);
    l->minFps = (std::clamp)(l->minFps, 1, l->maxFps);
  }
  bool live(double now) const { return lastPass_ >= 0 && now - lastPass_ < kIdleMs; }

  void leave() {
    following_ = false;
    starvedSince_ = fullSince_ = -1;
  }

  // Decides between the clock and following passes from the rate and busy share the passes show.
  void update(double now, bool tracked, const Limits& limits) {
    if (!tracked || !live(now)) {
      following_ = false;
      starvedSince_ = fullSince_ = -1;
      return;
    }
    while (!passes_.empty() && passes_.front().at <= now - kWindowMs) passes_.pop_front();
    if (now - liveSince_ < kWindowMs) return;  // too soon after the tracker appeared for a rate
    double busyMs = 0;
    for (const auto& p : passes_) busyMs += p.ms;
    const double hz = static_cast<double>(passes_.size()), busy = busyMs / kWindowMs;
    if (!following_) {
      const bool starved = hz < limits.targetHz && busy >= kBusyShare;
      if (!starved || now < lockUntil_) { starvedSince_ = -1; return; }
      if (starvedSince_ < 0) starvedSince_ = now;
      if (now - starvedSince_ < kStarvedMs) return;
      following_ = true;
      since_ = now;
      hzAtStart_ = hz;
      starvedSince_ = fullSince_ = -1;
      pending_ = true;
      return;
    }
    if (now - since_ >= kTrialMs && hz < hzAtStart_ + kGainHz && hz < limits.targetHz) {
      // No gain: the page and tracker are not fighting over the GPU, or following cannot help; wait longer each time.
      leave();
      lockUntil_ = now + backoffMs_;
      backoffMs_ = (std::min)(backoffMs_ * 2, kMaxBackoffMs);
      return;
    }
    if (hz < kFullHz || now < nextProbeAt_) fullSince_ = -1;
    else if (fullSince_ < 0) fullSince_ = now;
    else if (now - fullSince_ >= kFullMs) {
      // Tracking is full: let the timer try again. If tracking starves again it follows passes at once, and the next
      // try waits.
      leave();
      nextProbeAt_ = now + kProbeBackoffMs;
      backoffMs_ = 6000;
    }
  }

  mutable std::mutex mutex_;
  std::deque<Pass> passes_;
  double updatedAt_ = 0, clockNext_ = -1, lastPass_ = -1, liveSince_ = -1, lastFrame_ = -1, windowStart_ = -1, windowPassMs_ = 0;
  double starvedSince_ = -1, fullSince_ = -1, since_ = 0, hzAtStart_ = 0, lockUntil_ = 0, nextProbeAt_ = 0, backoffMs_ = 6000;
  bool pending_ = false, following_ = false;
  int windowPasses_ = 0, windowFrames_ = 0;
};

}  // namespace framepace
