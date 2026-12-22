#pragma once
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <deque>
#include <map>
#include <mutex>
#include <optional>
#include <string>
#include <vector>

namespace framegov {

inline constexpr int kTopFps = 60;
// A tracker beside a drawing page gives 55 to 59.5 fps even when the camera gives 60 (a lab measurement). A Tracking target above
// this counts as reached at this rate, or pressure would never end.
inline constexpr int kReachedFps = 58;
// A cut is judged on a window this long, once the page has been at its new limit for kSettleMs.
inline constexpr double kJudgeMs = 3000, kSettleMs = 1000;
// Results are whole counts over a window, so a rate this much under the baseline is not a loss.
inline constexpr double kBaselineSlackFps = 1;
// Tuning bounds and defaults. The panel's Render steppers offer this range in 5-unit steps and start from these defaults.
inline constexpr int kMinFloorFps = 20, kMaxFloorFps = 60, kDefaultFloorFps = 30;
inline constexpr int kMinTargetHz = 20, kMaxTargetHz = 60, kDefaultTargetHz = 45;
inline constexpr int kMinStepFps = 5, kMaxStepFps = 15, kDefaultStepFps = 15;

// floorFps: the lowest page limit the governor may set. targetHz: the tracking fps below which busy inference counts as
// pressure (a target above kReachedFps counts as reached at kReachedFps); a higher target keeps tracking ready at more cost
// to the page rate. stepFps: how far each cut lowers the page
// limit; the default 15 gives the original 60, 45, 30, 20 rungs.
struct Tuning {
  int floorFps = kDefaultFloorFps, targetHz = kDefaultTargetHz, stepFps = kDefaultStepFps;
  bool operator==(const Tuning&) const = default;
};
inline Tuning clamped(Tuning t) {
  return {(std::clamp)(t.floorFps, kMinFloorFps, kMaxFloorFps), (std::clamp)(t.targetHz, kMinTargetHz, kMaxTargetHz),
          (std::clamp)(t.stepFps, kMinStepFps, kMaxStepFps)};
}

struct Change {
  int fromFps = 0, toFps = 0;
  std::string text;
};

// The page, input providers and host loop have different clocks of work. All timestamps below
// are on the host's monotonic millisecond clock, including the raw sensor arrival timestamp.
// What the frame pacer is doing, which the governor must neither disturb nor be fooled by. following: frames follow tracking
// passes, so tracking is not what the clock at the page limit gives. hold: the pacer is judging that, or probing the clock,
// so no new page-rate trial starts.
struct Pacing {
  bool following = false, hold = false;
};

class Governor {
  struct Event { double at, value; };
  struct Source {
    bool running = false;
    std::deque<Event> inference, publications;
    // Result times of the last kRecentMs, for rates over a 3 s window; `inference` only holds the last second.
    std::deque<double> recent;
    double first = -1, last = -1, slowSince = -1, reportedHz = 0;
  };
  struct Timing {
    double hz, busy, gap95, age95;
  };
  using Window = std::map<uint32_t, Timing>;
  struct Trial {
    int previous;
    uint32_t source;
    double start, pageFps;
    Window baseline;
  };

 public:
  Governor() { ladder(); }

  bool enabled() const { return enabled_.load(); }

  void setEnabled(bool value) {
    std::lock_guard lock(mutex_);
    if (enabled() == value) return;
    enabled_ = value;
    restart();
  }

  // A new floor, target or step starts again from the full rate with fresh timing, as switching the governor on does.
  void setTuning(Tuning value) {
    std::lock_guard lock(mutex_);
    value = clamped(value);
    if (value == tuning_) return;
    tuning_ = value;
    ladder();
    restart();
  }
  Tuning tuning() const { std::lock_guard lock(mutex_); return tuning_; }

  void running(uint32_t id, bool value) {
    std::lock_guard lock(mutex_);
    auto& s = sources_[id];
    if (!value) {
      s = {};
      baseline_.erase(id);
    }
    s.running = value;
  }

  void page(double now, double fps) {
    std::lock_guard lock(mutex_);
    page_ = {now, std::isfinite(fps) && fps > 0 ? fps : 0};
  }

  void publication(uint32_t id, double now, double capture, double hz) {
    std::lock_guard lock(mutex_);
    auto& s = sources_[id];
    if (!enabled() || !s.running) return;
    s.reportedHz = hz;
    append(s.publications, now, capture > 0 && capture <= now ? now - capture : -1);
  }

  void inference(uint32_t id, double now, double duration) {
    if (!std::isfinite(duration) || duration < 0) return;
    std::lock_guard lock(mutex_);
    auto& s = sources_[id];
    if (!enabled() || !s.running) return;
    if (s.last < 0 || now - s.last >= 1000) {
      s.first = now;
      s.slowSince = -1;
    }
    append(s.inference, now, duration);
    while (!s.recent.empty() && s.recent.front() <= now - kRecentMs) s.recent.pop_front();
    if (s.recent.size() == 1024) s.recent.pop_front();
    s.recent.push_back(now);
    s.last = now;
  }

  // The tracking fps each input gave with the page at the full limit and frames on the clock, which is what Sync off gives,
  // over the last clean 3 s window. It stays put while a cut or following changes things; a cut or following mode whose own
  // 3 s window ends below it is undone.
  std::optional<double> baseline(uint32_t id) const {
    std::lock_guard lock(mutex_);
    const auto it = baseline_.find(id);
    if (it == baseline_.end()) return std::nullopt;
    return it->second;
  }
  std::map<uint32_t, double> baselines() const { std::lock_guard lock(mutex_); return baseline_; }
  // A cut is being judged. The pacer starts no following trial meanwhile, so the two never share a window.
  bool judging() const { std::lock_guard lock(mutex_); return trial_.has_value(); }

  // pacing.hold: the host is judging frames that follow tracking passes, so no new trial starts; a trial already running
  // still ends.
  bool tick(double now, Change* out, Pacing pacing = {}) {
    const bool hold = pacing.hold;
    std::lock_guard lock(mutex_);
    if (!enabled() || now < nextSample_) return false;
    nextSample_ = now + 200;
    Window current;
    bool live = false, warming = false;
    std::optional<uint32_t> slow;
    for (auto& [id, s] : sources_) {
      if (s.last < 0 || now - s.last >= 3000) continue;
      live = true;
      trim(s.inference, now);
      trim(s.publications, now);
      if (now - s.first < 1000 || s.inference.size() < 2) {
        s.slowSince = -1;
        warming = true;
        continue;
      }
      const Timing t = measure(s, green());
      // A stalled stream still fills most of the rolling window. Require a result within two
      // expected periods, allowing 50 ms for jitter on faster providers.
      if (now - s.last > (std::max)(50.0, 2000.0 / t.hz)) {
        s.slowSince = -1;
        warming = true;
        continue;
      }
      current.emplace(id, t);
      if (!pressure(t) || now < settleUntil_) s.slowSince = -1;
      else if (s.slowSince < 0) s.slowSince = now;
      else if (now - s.slowSince >= 1000 && (!slow || t.hz < current.at(*slow).hz)) slow = id;
    }
    if (!live) {
      cleanSince_ = -1;
      trial_.reset();
      resetRetries();
      nextLower_ = 1;
      return level_ != 0 && change(now, 0, "tracker idle", out);
    }
    measureBaseline(now, pacing);
    if (trial_) return evaluate(now, current, out);
    if (now < settleUntil_ || current.empty()) {
      recoveredSince_ = -1;
      return false;
    }
    const bool recovered = !warming && std::none_of(current.begin(), current.end(), [this](const auto& entry) { return pressure(entry.second); });
    if (!recovered) recoveredSince_ = -1;
    else if (recoveredSince_ < 0) recoveredSince_ = now;
    if (recovered && now - recoveredSince_ >= 2000) {
      nextLower_ = level_ + 1;
      retryLowerAt_ = 0;
    }

    // The first cut waits for the baseline: without what the full limit gives there is nothing to judge a cut against.
    if (slow && !hold && now >= retryLowerAt_ && freshPage(now) && (level_ > 0 || baseline_.count(*slow))) {
      // A limit above what the app already draws frees no render time. Skip it,
      // and leave a page already at the bottom of the ladder alone.
      int target = (std::max)(level_ + 1, nextLower_);
      while (target < levels() && page_.value < ladder_[target] + 1) ++target;
      if (target < levels()) {
        trial_ = Trial{level_, *slow, now, page_.value, current};
        char why[120];
        std::snprintf(why, sizeof(why), "trial: tracking %.0f fps, input %u, page %.1f fps", current.at(*slow).hz, *slow, page_.value);
        return change(now, target, why, out);
      }
    }
    // Even when green is unreachable, recheck whether a previously useful cap still helps.
    if (level_ > 0 && !warming && !hold && now >= retryHigherAt_ &&
        ((recovered && now - recoveredSince_ >= 2000) || now >= recheckAt_)) {
      trial_ = Trial{level_, 0, now, page_.value, current};
      return change(now, level_ - 1, "recovery trial", out);
    }
    return false;
  }

  int fps() const { std::lock_guard lock(mutex_); return ladder_[level_]; }
  std::string describe() const {
    std::lock_guard lock(mutex_);
    const bool seen = std::any_of(sources_.begin(), sources_.end(), [](const auto& entry) { return entry.second.last >= 0; });
    return std::to_string(ladder_[level_]) + " fps, " + (lastText_.empty() ? (seen ? "steady" : "no tracker") : lastText_);
  }

 private:
  static constexpr double kRecentMs = 3500;
  double green() const { return (std::min)(tuning_.targetHz, kReachedFps); }
  bool pressure(const Timing& t) const { return t.hz < green() && t.busy >= 0.5; }
  int levels() const { return static_cast<int>(ladder_.size()); }
  // Rungs from 60 fps down by the step while above the floor, then the floor itself: step 15 with a 40 fps floor gives
  // 60, 45, 40; step 5 with a 45 fps floor gives 60, 55, 50, 45.
  void ladder() {
    ladder_.clear();
    for (int fps = kTopFps; fps > tuning_.floorFps; fps -= tuning_.stepFps) ladder_.push_back(fps);
    ladder_.push_back(tuning_.floorFps);
  }
  // Provider status is edge-triggered and may not be repeated after a live change.
  void restart() {
    for (auto& [id, source] : sources_) {
      const bool running = source.running;
      source = {};
      source.running = running;
    }
    page_ = {-1, 0};
    trial_.reset();
    level_ = 0;
    lastText_.clear();
    nextSample_ = settleUntil_ = recheckAt_ = 0;
    recoveredSince_ = cleanSince_ = -1;
    baseline_.clear();
    resetRetries();
  }
  // Tracking fps over the 3 s window that ends now and begins no earlier than `from`; -1 while that is shorter than the window.
  static double fpsSince(const Source& s, double now, double from) {
    const double begin = (std::max)(from, now - kJudgeMs);
    const double span = now - begin;
    if (span < kJudgeMs - 250) return -1;
    return static_cast<double>(std::count_if(s.recent.begin(), s.recent.end(), [&](double at) { return at > begin; })) * 1000 / span;
  }
  // The baseline is read only where nothing has moved the page limit or the frame start: the full limit, no trial or settling,
  // frames on the clock, three seconds in a row. A clock probe of the pacer qualifies; it holds trials, not this reading.
  void measureBaseline(double now, Pacing pacing) {
    const bool clean = level_ == 0 && !trial_ && !pacing.following && now >= settleUntil_;
    if (!clean) {
      cleanSince_ = -1;
      return;
    }
    if (cleanSince_ < 0) cleanSince_ = now;
    if (now - cleanSince_ < kJudgeMs) return;
    for (const auto& [id, s] : sources_) {
      if (s.last < 0 || now - s.last >= 1000 || now - s.first < kJudgeMs) continue;
      const double fps = fpsSince(s, now, cleanSince_);
      if (fps >= 0) baseline_[id] = fps;
    }
  }
  static void trim(std::deque<Event>& events, double now) {
    while (!events.empty() && events.front().at <= now - 1000) events.pop_front();
  }
  static void append(std::deque<Event>& events, double now, double value) {
    trim(events, now);
    if (events.size() == 512) events.pop_front();  // Bound memory even if a provider floods callbacks between host ticks.
    events.push_back({now, value});
  }
  static double p95(std::vector<double>& values) {
    if (values.empty()) return -1;
    const auto at = values.begin() + (values.size() * 95 - 1) / 100;
    std::nth_element(values.begin(), at, values.end());
    return *at;
  }
  static Timing measure(const Source& s, double green) {
    double busy = 0;
    for (const auto& e : s.inference) busy += e.value;
    std::vector<double> gaps, ages;
    double previous = -1;
    for (const auto& e : s.publications) {
      if (previous >= 0) gaps.push_back(e.at - previous);
      if (e.value >= 0) ages.push_back(e.value);
      previous = e.at;
    }
    // A window edge can miss one completion. Do not cut against a fresh green provider reading.
    double hz = static_cast<double>(s.inference.size());
    if (!s.publications.empty() && std::isfinite(s.reportedHz) && s.reportedHz >= green) hz = (std::max)(hz, s.reportedHz);
    return {hz, busy / 1000, p95(gaps), p95(ages)};
  }
  static bool faster(double before, double after) {
    return after >= 0 && before - after >= (std::max)(5.0, before * 0.2);
  }
  // Count a move into green or a gain beyond one window-edge result. At comparable
  // rates, a shorter publication tail or fresher pose can also justify a reduction.
  bool better(const Timing& a, const Timing& b) const {
    if ((a.hz >= green()) != (b.hz >= green())) return b.hz >= green();
    if (std::abs(a.hz - b.hz) >= 3) return b.hz > a.hz;
    return faster(a.gap95, b.gap95) || faster(a.age95, b.age95);
  }
  bool freshPage(double now) const { return page_.value > 0 && now - page_.at <= 1250; }

  bool evaluate(double now, const Window& current, Change* out) {
    const Trial& test = *trial_;
    const bool down = level_ > test.previous;
    // Exclude the old limit from the one-second window. Page FPS refreshes once
    // per second and is sent every half second, so it can lag behind the hands.
    if (now - test.start < 1200) return false;
    bool harmed = false, missing = false;
    for (const auto& [id, before] : test.baseline) {
      const auto it = current.find(id);
      if (it == current.end()) { missing = true; continue; }
      const auto& after = it->second;
      if (after.hz < green() && better(after, before)) harmed = true;
    }
    const bool effective = freshPage(now) && page_.at >= test.start + 1000 && page_.value <= test.pageFps - 1;
    // A cut is kept or undone on the 3 s after it has settled, so a one-second wobble decides nothing. Plain harm ends it sooner.
    if (down && !harmed && now - test.start < kSettleMs + kJudgeMs) return false;
    const int previous = test.previous;
    if (down) {
      bool helped = false;
      if (!missing && !harmed && effective) {
        Timing after = current.at(test.source);
        const double fps = fpsSince(sources_.at(test.source), now, test.start + kSettleMs);
        if (fps >= 0) after.hz = fps;
        const auto base = baseline_.find(test.source);
        const bool below = fps >= 0 && base != baseline_.end() && fps < base->second - kBaselineSlackFps;
        helped = fps >= 0 && !below && better(test.baseline.at(test.source), after);
      }
      trial_.reset();
      if (!helped) {
        // An intermediate limit can be useless even when the next one helps.
        // Restore the best observed limit between trials instead of walking blindly to 20.
        nextLower_ = level_ + 1;
        retryLowerAt_ = now + (nextLower_ == levels() ? 30000 : 4000);
        if (nextLower_ == levels()) nextLower_ = previous + 1;
        return change(now, previous, "no tracking benefit", out);
      }
      resetRetries();
      recheckAt_ = now + 15000;
    } else {
      trial_.reset();
      if (harmed || missing) {
        retryHigherAt_ = now + backoffMs_;
        backoffMs_ = (std::min)(backoffMs_ * 2, 48000.0);
        return change(now, previous, missing ? "tracking interrupted" : "tracking worsened", out);
      }
      resetRetries();
      recheckAt_ = now + 15000;
    }
    return false;
  }

  void resetRetries() {
    nextLower_ = level_ + 1;
    retryLowerAt_ = retryHigherAt_ = 0;
    backoffMs_ = 6000;
  }
  bool change(double now, int level, const char* reason, Change* out) {
    const int from = ladder_[level_];
    level_ = level;
    settleUntil_ = now + 1000;
    recoveredSince_ = -1;
    for (auto& entry : sources_) entry.second.slowSince = -1;
    lastText_ = std::to_string(from) + " -> " + std::to_string(ladder_[level]) + " fps (" + reason + ")";
    if (out) *out = {from, ladder_[level], lastText_};
    return true;
  }

  std::atomic<bool> enabled_{true};
  mutable std::mutex mutex_;
  std::map<uint32_t, Source> sources_;
  std::map<uint32_t, double> baseline_;
  double cleanSince_ = -1;
  Tuning tuning_;
  std::vector<int> ladder_;
  Event page_{-1, 0};
  std::optional<Trial> trial_;
  double nextSample_ = 0, settleUntil_ = 0, recoveredSince_ = -1;
  double retryLowerAt_ = 0, retryHigherAt_ = 0, recheckAt_ = 0, backoffMs_ = 6000;
  int level_ = 0, nextLower_ = 1;
  std::string lastText_;
};

}  // namespace framegov
