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
// Tuning bounds and defaults. The panel's Render steppers offer this range in 5-unit steps and start from these defaults.
inline constexpr int kMinFloorFps = 20, kMaxFloorFps = 60, kDefaultFloorFps = 30;
inline constexpr int kMinTargetHz = 20, kMaxTargetHz = 60, kDefaultTargetHz = 45;
inline constexpr int kMinStepFps = 5, kMaxStepFps = 15, kDefaultStepFps = 15;

// floorFps: the lowest page limit the governor may set. targetHz: the tracking rate below which busy inference counts as
// pressure; a higher target keeps tracking ready at more cost to the page rate. stepFps: how far each cut lowers the page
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
class Governor {
  struct Event { double at, value; };
  struct Source {
    bool running = false;
    std::deque<Event> inference, publications;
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
    if (!value) s = {};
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
    s.last = now;
  }

  // hold: the host is trying a gentler fix (frames that follow tracking passes), so no new cut starts; a trial already
  // running still ends.
  bool tick(double now, Change* out, bool hold = false) {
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
      trial_.reset();
      resetRetries();
      nextLower_ = 1;
      return level_ != 0 && change(now, 0, "tracker idle", out);
    }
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

    if (slow && !hold && now >= retryLowerAt_ && freshPage(now)) {
      // A limit above what the app already draws frees no render time. Skip it,
      // and leave a page already at the bottom of the ladder alone.
      int target = (std::max)(level_ + 1, nextLower_);
      while (target < levels() && page_.value < ladder_[target] + 1) ++target;
      if (target < levels()) {
        trial_ = Trial{level_, *slow, now, page_.value, current};
        char why[120];
        std::snprintf(why, sizeof(why), "trial: tracking %.0f Hz, input %u, page %.1f fps", current.at(*slow).hz, *slow, page_.value);
        return change(now, target, why, out);
      }
    }
    // Even when green is unreachable, recheck whether a previously useful cap still helps.
    if (level_ > 0 && !warming && now >= retryHigherAt_ &&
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
  double green() const { return tuning_.targetHz; }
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
    recoveredSince_ = -1;
    resetRetries();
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
    if (down && !harmed && !effective && now - test.start < 2600) return false;
    const int previous = test.previous;
    if (down) {
      const bool helped = !missing && !harmed && effective && better(test.baseline.at(test.source), current.at(test.source));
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
