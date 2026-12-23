#pragma once
// Host-driven page frames. With Sync render with tracking on, the browser draws a frame only when the host asks for one
// (CefBrowserHost::SendExternalBeginFrame). The pacer decides when: at the render limit's rate (60 fps) on the host's own
// clock, like the browser's timer, or, while tracking is starved and following measurably beats the clock, right after each
// tracking pass publishes its hand frame, so the frame and the next pass do not queue on the GPU together.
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
// Rates are read over the last second, as the governor reads them; a trial or a clock reading uses kJudgeMs.
inline constexpr double kWindowMs = 1000;
inline constexpr double kJudgeMs = 3000;
// Following a tracker only pays where the page and the tracker fight for the GPU. Where the browser's own timer already
// keeps tracking green (a frame and a pass fit one camera period), host-driven frames start later than the timer's would
// settle, and the page drops. So frames follow the clock until tracking is starved, and follow passes only while that beats
// the clock. Starved is judged slightly longer than the governor does (1 s), so a page-rate cut, which is the cheaper fix,
// is tried first.
inline constexpr double kStarvedMs = 1500;    // starved this long before following passes
inline constexpr double kCutFirstMs = 1000;   // the governor's chance to cut the page rate before following starts
inline constexpr double kTrialMs = kJudgeMs;  // following is judged on this long a window
inline constexpr double kGainFps = 3;         // and must beat the clock's reading by this much, or reach the target
inline constexpr double kSlackFps = 1;        // following never ends below the tracking fps the page at the full limit gave, less this
inline constexpr double kBaselineSampleMs = 500;  // the clock probe outlasts the governor's 200 ms sampling, so it can re-read its baseline
inline constexpr double kRecheckMs = 15000;   // a kept following mode is measured against the clock again this often
inline constexpr double kBusyShare = 0.5;     // tracker busy at least this share of the time counts as starved when slow
inline constexpr double kFullFps = 58;        // tracking this fast for kFullMs: try the clock again, and the lowest "reached"
inline constexpr double kFullMs = 5000;
inline constexpr double kProbeBackoffMs = 30000;
inline constexpr double kMaxBackoffMs = 60000;
// The hand frame follows the pass's timing event by a moment. A frame waits this long for it, then starts anyway, so a pass that
// publishes no hand frame still gets its page frame.
inline constexpr double kPublishWaitMs = 8;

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
  // Tracking target: below it, with the tracker busy, tracking counts as starved. A target above kFullFps counts as reached
  // at kFullFps.
  int targetHz = 45;
  // The governor is judging a page-rate cut: no following trial starts meanwhile.
  bool cutTrial = false;
};

struct Report {
  bool following = false;  // frames followed tracking passes at the end of this window
  double pageFps = 0, trackingHz = 0, passMs = 0;
  int passes = 0, frames = 0;
};

class Pacer {
 public:
  // A tracker thread: one tracking pass of input `source` ended after `durationMs` of work (its timing event). Inputs are
  // judged one by one, as the governor judges them; only the input being followed starts frames, and it starts one when the
  // pass's hand frame is published (passPublished), which comes a moment later.
  void passTimed(double now, double durationMs, uint32_t source = 0) {
    std::lock_guard lock(mutex_);
    Stream& s = streams_[source];
    if (!live(s, now)) s.liveSince = now;
    s.lastPass = now;
    if (following_ && source == lead_) {
      ++trialPasses_;
      if (!pending_) awaiting_ = true, timedAt_ = now;
    }
    if (s.passes.size() == 1024) s.passes.pop_front();
    s.passes.push_back({now, (std::max)(0.0, durationMs)});
    ++windowPasses_;
    windowPassMs_ += (std::max)(0.0, durationMs);
  }

  // The hand frame of input `source` was published. Its page frame draws this pose, not the one before it, and the next
  // tracking pass has usually started already.
  void passPublished(uint32_t source = 0) {
    std::lock_guard lock(mutex_);
    if (following_ && source == lead_) {
      pending_ = published_ = true;
      awaiting_ = false;
    }
  }

  // Whether the frame the last due() started was for a published hand pass. False for a clock frame, for a Render-floor frame
  // (nothing published within the minimum rate's interval), for one that stopped waiting for the hand frame (kPublishWaitMs)
  // and for the first frame of following.
  bool lastFrameAfterHandPass() const {
    std::lock_guard lock(mutex_);
    return lastAfterPass_;
  }

  // The tracking fps each input gave with the page at the full limit and frames on the clock (the governor's baselines).
  // Following that ends below it is undone. Replaced as a whole, so a baseline the governor dropped is dropped here too.
  void setBaselines(std::map<uint32_t, double> baselines) {
    std::lock_guard lock(mutex_);
    baseline_ = std::move(baselines);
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
    if (awaiting_ && now - timedAt_ >= kPublishWaitMs) pending_ = true, awaiting_ = false;
    const double gap = lastFrame_ < 0 ? 1e9 : now - lastFrame_;
    if (gap + kSlackMs < interval) return false;
    if (!pending_ && gap + kSlackMs < 1000.0 / limits.minFps) return false;
    clockNext_ = now + interval;  // the clock resumes from the last frame if following ends
    return start(now);
  }

  // Milliseconds the loop may sleep before it must look again; a display slot or tracker event wakes it sooner.
  double waitMs(double now, Limits limits) const {
    std::lock_guard lock(mutex_);
    clamp(&limits);
    if (!following_) return (std::max)({1.0, clockNext_ - now - kSlackMs, lastFrame_ < 0 ? 0 : lastFrame_ + 500.0 / limits.maxFps - now});
    const double gap = lastFrame_ < 0 ? 1e9 : now - lastFrame_;
    const double cap = (std::max)(0.0, 1000.0 / limits.maxFps - kSlackMs - gap);
    const double deadline = (std::max)(0.0, 1000.0 / limits.minFps - kSlackMs - gap);
    double wait = (std::max)(1.0, pending_ ? cap : (std::max)(cap, deadline));
    if (awaiting_) wait = (std::min)(wait, (std::max)(1.0, kPublishWaitMs - (now - timedAt_)));
    return wait;
  }

  bool following() const {
    std::lock_guard lock(mutex_);
    return following_;
  }

  // True while the pacer is judging following (its first window) or measuring the clock for a recheck: the governor should
  // start no page-rate trial meanwhile, which would change the window under judgment. Waiting to follow holds nothing.
  bool holdsCuts() const {
    std::lock_guard lock(mutex_);
    return (following_ && updatedAt_ - since_ < kTrialMs + 500) || updatedAt_ < probeUntil_;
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
    lastAfterPass_ = following_ && published_;
    pending_ = awaiting_ = published_ = false;
    ++windowFrames_;
    return true;
  }
  static void clamp(Limits* l) {
    l->maxFps = (std::clamp)(l->maxFps, 1, 240);
    l->minFps = (std::clamp)(l->minFps, 1, l->maxFps);
  }
  static bool live(const Stream& s, double now) { return s.lastPass >= 0 && now - s.lastPass < kIdleMs; }

  void leave(double now) {
    following_ = trialing_ = awaiting_ = published_ = false;
    starvedSince_ = fullSince_ = -1;
    clockSince_ = now;
  }

  // Decides between the clock and following passes from the rate and busy share each live input's passes show. Any input
  // that is starved can start following; the slowest one is followed, and its rate judges the trial and the probe.
  void update(double now, bool tracked, const Limits& limits) {
    struct Rate { uint32_t id; double fps, busy, clockFps; };
    const double reached = (std::min)(static_cast<double>(limits.targetHz), kFullFps);
    std::vector<Rate> rates;
    for (auto& [id, s] : streams_) {
      while (!s.passes.empty() && s.passes.front().at <= now - kJudgeMs) s.passes.pop_front();
      if (!live(s, now) || now - s.liveSince < kWindowMs) continue;  // idle, or too soon after it appeared for a rate
      double busyMs = 0;
      int count = 0, long3 = 0;
      for (const auto& p : s.passes) {
        ++long3;
        if (p.at <= now - kWindowMs) continue;
        busyMs += p.ms;
        ++count;
      }
      // The clock's reading is over 3 s when the input has run that long on the clock; otherwise over the last second.
      const bool clockLong = now - clockSince_ >= kJudgeMs && now - s.liveSince >= kJudgeMs;
      rates.push_back({id, static_cast<double>(count), busyMs / kWindowMs, clockLong ? long3 * 1000.0 / kJudgeMs : count});
    }
    const bool anyLive = std::any_of(streams_.begin(), streams_.end(), [&](const auto& e) { return live(e.second, now); });
    if (!tracked || !anyLive) {
      leave(now);
      return;
    }
    if (clockSince_ < 0) clockSince_ = now;
    if (!following_) {
      if (now < probeUntil_) { starvedSince_ = -1; return; }  // the clock is being measured against a kept following mode
      const Rate* slowest = nullptr;
      for (const auto& r : rates)
        if (r.fps < reached && r.busy >= kBusyShare && (!slowest || r.fps < slowest->fps)) slowest = &r;
      if (!slowest || now < lockUntil_) {
        starvedSince_ = -1;
        if (now >= probeUntil_) recheck_ = false;
        return;
      }
      if (starvedSince_ < 0) starvedSince_ = now;
      // It follows only after a clock reading of kJudgeMs, which the trial is judged against and which the governor's
      // baseline (read on the same clock) is ready with too. The governor then gets kCutFirstMs to start the page-rate cut,
      // the cheaper fix, and the pacer never follows while that cut is judged. A recheck has had both already.
      if (limits.cutTrial || now - clockSince_ < kJudgeMs + (recheck_ ? 0 : kCutFirstMs)) return;
      // A recheck resumes at once: the starvation it measured is the clock's reading, three seconds of it.
      if (!recheck_ && now - starvedSince_ < kStarvedMs) return;
      recheck_ = false;
      following_ = true;
      trialing_ = true;
      lead_ = slowest->id;
      since_ = now;
      clockFps_ = slowest->clockFps;
      trialPasses_ = 0;
      starvedSince_ = fullSince_ = -1;
      pending_ = true;
      return;
    }
    const auto lead = std::find_if(rates.begin(), rates.end(), [&](const Rate& r) { return r.id == lead_; });
    if (lead == rates.end()) {  // the followed input went idle while another still runs
      leave(now);
      return;
    }
    if (trialing_ && now - since_ >= kTrialMs) {
      // Judged on the whole window, not its last second. Following stays only if it beats the clock (or reaches the target),
      // and never leaves tracking below what the page at the full limit gave: that is what Sync off gives.
      const double fps = trialPasses_ * 1000.0 / (now - since_);
      const auto base = baseline_.find(lead_);
      const bool belowBaseline = base != baseline_.end() && fps < base->second - kSlackFps;
      if (belowBaseline || (fps < clockFps_ + kGainFps && fps < reached)) {
        // The page and tracker are not fighting over the GPU, or following cannot help; wait longer each time.
        leave(now);
        lockUntil_ = now + backoffMs_;
        backoffMs_ = (std::min)(backoffMs_ * 2, kMaxBackoffMs);
        return;
      }
      trialing_ = false;
      recheckAt_ = now + kRecheckMs;
    }
    const double fps = lead->fps;
    if (!trialing_ && now >= recheckAt_ && !limits.cutTrial) {
      // Following has kept tracking better for a while. Frames go back to the clock for one judged window plus kBaselineSampleMs, and
      // frames follow passes again only if that reading shows it still beats the clock.
      leave(now);
      probeUntil_ = now + kJudgeMs + kBaselineSampleMs;
      recheck_ = true;
      return;
    }
    if (fps < kFullFps || now < nextProbeAt_) fullSince_ = -1;
    else if (fullSince_ < 0) fullSince_ = now;
    else if (now - fullSince_ >= kFullMs) {
      // Tracking is full: let the timer try again. If tracking starves again it must starve for kStarvedMs before it
      // follows passes again, and the next try waits.
      leave(now);
      nextProbeAt_ = now + kProbeBackoffMs;
      backoffMs_ = 6000;
    }
  }

  mutable std::mutex mutex_;
  std::map<uint32_t, Stream> streams_;
  std::map<uint32_t, double> baseline_;
  uint32_t lead_ = 0;
  double updatedAt_ = 0, clockNext_ = -1, lastFrame_ = -1, windowStart_ = -1, windowPassMs_ = 0;
  double starvedSince_ = -1, fullSince_ = -1, since_ = 0, clockFps_ = 0, clockSince_ = -1, lockUntil_ = 0, nextProbeAt_ = 0, backoffMs_ = 6000;
  double timedAt_ = 0, recheckAt_ = 0, probeUntil_ = 0;
  bool lastAfterPass_ = false, published_ = false, pending_ = false, awaiting_ = false, following_ = false, trialing_ = false, recheck_ = false;
  int windowPasses_ = 0, windowFrames_ = 0, trialPasses_ = 0;
};

}  // namespace framepace
