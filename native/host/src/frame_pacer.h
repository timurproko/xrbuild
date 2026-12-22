#pragma once
// Host-driven page frames. With Sync render with tracking on, the browser draws a frame only when the host asks for one
// (CefBrowserHost::SendExternalBeginFrame). The pacer decides when: at the render limit's rate (60 Hz) on the host's own
// clock, like the browser's timer, or, while tracking is starved, right after each tracking pass ends, so the frame and
// the next pass do not queue on the GPU together.
// All times are on the host's monotonic millisecond clock.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <deque>
#include <map>
#include <mutex>
#include <vector>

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

// The browser's own frame rate setting while the host starts the frames. The browser drops a frame that reaches its frame
// capturer sooner than 1 / setting after the last one it kept, and it times a host-started frame by the moment the host
// started it, so a setting at the page limit would drop the frames that the loop's wake-up jitter starts a little early.
// The clock never starts frames closer than half a page interval, so twice the page limit keeps every frame it starts.
inline int browserFrameRate(int pageLimitFps) { return 2 * pageLimitFps; }

struct Limits {
  // Render limit: the governor's current page rate. Frames come no more often than this on average, and never closer than
  // half of 1000 / maxFps apart.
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
  // A tracker thread: one tracking pass of input `source` ended after `durationMs` of work. Inputs are judged one by one,
  // as the governor judges them; only the input being followed starts frames.
  void passEnded(double now, double durationMs, uint32_t source = 0) {
    std::lock_guard lock(mutex_);
    Stream& s = streams_[source];
    if (!live(s, now)) s.liveSince = now;
    s.lastPass = now;
    if (following_ && source == lead_) pending_ = true;
    if (s.passes.size() == 512) s.passes.pop_front();
    s.passes.push_back({now, (std::max)(0.0, durationMs)});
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
      // After a late wake the schedule catches up, but never with two frames closer than half an interval: the browser would
      // drop the second (see browserFrameRate()).
      if (lastFrame_ >= 0 && now - lastFrame_ < interval / 2) return false;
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
    if (!following_) return (std::max)({1.0, clockNext_ - now - kSlackMs, lastFrame_ < 0 ? 0 : lastFrame_ + 500.0 / limits.maxFps - now});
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
  struct Stream {
    std::deque<Pass> passes;
    double lastPass = -1, liveSince = -1;
  };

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
  static bool live(const Stream& s, double now) { return s.lastPass >= 0 && now - s.lastPass < kIdleMs; }

  void leave() {
    following_ = false;
    starvedSince_ = fullSince_ = -1;
  }

  // Decides between the clock and following passes from the rate and busy share each live input's passes show. Any input
  // that is starved can start following; the slowest one is followed, and its rate judges the trial and the probe.
  void update(double now, bool tracked, const Limits& limits) {
    struct Rate { uint32_t id; double hz, busy; };
    std::vector<Rate> rates;
    for (auto& [id, s] : streams_) {
      while (!s.passes.empty() && s.passes.front().at <= now - kWindowMs) s.passes.pop_front();
      if (!live(s, now) || now - s.liveSince < kWindowMs) continue;  // idle, or too soon after it appeared for a rate
      double busyMs = 0;
      for (const auto& p : s.passes) busyMs += p.ms;
      rates.push_back({id, static_cast<double>(s.passes.size()), busyMs / kWindowMs});
    }
    const bool anyLive = std::any_of(streams_.begin(), streams_.end(), [&](const auto& e) { return live(e.second, now); });
    if (!tracked || !anyLive) {
      following_ = false;
      starvedSince_ = fullSince_ = -1;
      return;
    }
    if (!following_) {
      const Rate* slowest = nullptr;
      for (const auto& r : rates)
        if (r.hz < limits.targetHz && r.busy >= kBusyShare && (!slowest || r.hz < slowest->hz)) slowest = &r;
      if (!slowest || now < lockUntil_) { starvedSince_ = -1; return; }
      if (starvedSince_ < 0) starvedSince_ = now;
      if (now - starvedSince_ < kStarvedMs) return;
      following_ = true;
      lead_ = slowest->id;
      since_ = now;
      hzAtStart_ = slowest->hz;
      starvedSince_ = fullSince_ = -1;
      pending_ = true;
      return;
    }
    const auto lead = std::find_if(rates.begin(), rates.end(), [&](const Rate& r) { return r.id == lead_; });
    if (lead == rates.end()) {  // the followed input went idle while another still runs
      leave();
      return;
    }
    const double hz = lead->hz;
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
      // Tracking is full: let the timer try again. If tracking starves again it must starve for kStarvedMs before it
      // follows passes again, and the next try waits.
      leave();
      nextProbeAt_ = now + kProbeBackoffMs;
      backoffMs_ = 6000;
    }
  }

  mutable std::mutex mutex_;
  std::map<uint32_t, Stream> streams_;
  uint32_t lead_ = 0;
  double updatedAt_ = 0, clockNext_ = -1, lastFrame_ = -1, windowStart_ = -1, windowPassMs_ = 0;
  double starvedSince_ = -1, fullSince_ = -1, since_ = 0, hzAtStart_ = 0, lockUntil_ = 0, nextProbeAt_ = 0, backoffMs_ = 6000;
  bool pending_ = false, following_ = false;
  int windowPasses_ = 0, windowFrames_ = 0;
};

}  // namespace framepace
