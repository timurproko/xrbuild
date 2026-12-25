#pragma once
// Frame-rate governor and page-frame pacer tests (frame_governor.h, frame_pacer.h). CEF- and device-free: they run as their own
// executable, frame-governor-tests, and inside host-tests.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <deque>
#include <functional>
#include <map>
#include <string>
#include <utility>
#include <vector>

#include "../src/frame_governor.h"
#include "../src/frame_pacer.h"
#include "../src/present_gate.h"

inline int g_governorFailures = 0;
#define GOV_EXPECT(cond)                                                 \
  do {                                                                   \
    if (!(cond)) {                                                       \
      std::printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond);        \
      g_governorFailures++;                                              \
    }                                                                    \
  } while (0)

// ---- frame-rate governor. Plants use measured numbers: a windowed app 59 fps / 8 ms and a heavy app on the 4K
// display 27 fps / 25-36 ms (site logs); the same 10 ms render gave 31 fps / 30 ms at 60 fps and 59 fps at 30 fps (bench).
struct GovernorRun {
  framegov::Governor governor;
  double now = 0, pageCapacity = 60;
  bool pageSeen = true, running = true, hold = false, following = false;
  std::map<uint32_t, double> next;
  std::vector<std::pair<double, framegov::Change>> changes;
  // plant(source, cap, now) gives that input's {rate, inference ms} under the current page rate; rate 0: no results.
  template <class Plant> void runSources(double seconds, uint32_t sources, Plant plant) {
    const double end = now + seconds * 1000;
    for (uint32_t id = 0; id < sources; ++id) governor.running(id, running);
    for (; now < end; now += 16) {
      if (pageSeen) governor.page(now, (std::min)(pageCapacity, double(governor.fps())));
      for (uint32_t id = 0; id < sources; ++id) {
        double& due = next[id];
        for (;;) {
          const auto [hz, ms] = plant(id, governor.fps(), now);
          if (hz <= 0) { due = now; break; }
          if (due > now) break;
          governor.inference(id, due, ms);
          governor.publication(id, due, due - ms, hz);
          due += 1000.0 / hz;
        }
      }
      framegov::Change c;
      if (governor.tick(now, &c, framegov::Pacing{following, hold})) changes.push_back({now, c});
    }
  }
  template <class Plant> void run(double seconds, Plant plant) {
    runSources(seconds, 1, [&](uint32_t, int cap, double t) { return plant(cap, t); });
  }
};
static void testFrameGovernor() {
  using Plant = std::pair<double, double>;
  // An idle GPU: 57-62 Hz with 8 ms inference for 60 s never changes the page rate.
  {
    GovernorRun r;
    r.run(60, [](int, double t) { return Plant{59.5 + 2.5 * std::sin(t / 700.0), 8.0}; });
    GOV_EXPECT(r.changes.empty() && r.governor.fps() == 60);
  }
  // The green boundary and the reported 60 fps / 49 Hz interaction must survive busy inference and a short dip.
  for (double hz : {45.0, 49.0, 54.0}) {
    GovernorRun r;
    r.run(30, [hz](int, double t) { return t > 5000 && t < 5250 ? Plant{29, 30} : Plant{hz, 13.5}; });
    GOV_EXPECT(r.changes.empty() && r.governor.fps() == 60);
  }
  // The 4K trace unchanged by pacing must not leave the page parked at 20. The first cut waits for the baseline, three seconds
  // of the full limit, and is judged on three seconds after it settles.
  {
    GovernorRun r;
    r.run(9, [](int, double t) { return Plant{27.0, 30.5 + 5.5 * std::sin(t / 300.0)}; });
    GOV_EXPECT(r.changes.size() == 2 && r.governor.fps() == 60);
    if (r.changes.size() == 2) {
      GOV_EXPECT(r.changes[0].second.toFps == 45 && r.changes[1].second.toFps == 60);
      GOV_EXPECT(r.changes[0].first >= 3000 && r.changes[0].first <= 3400);
      GOV_EXPECT(r.changes[1].first - r.changes[0].first >= framegov::kSettleMs + framegov::kJudgeMs);
      GOV_EXPECT(r.changes[0].second.text.find("tracking 27 fps") != std::string::npos);
    }
  }
  // A 45 fps probe cannot free time on a 32 fps page. Stale or already slower pages are not candidates.
  {
    const auto slow = [](int, double) { return Plant{29, 30}; };
    GovernorRun r;
    r.pageCapacity = 32;
    r.run(8, slow);
    GOV_EXPECT(r.changes.size() == 2 && r.changes.front().second.toFps == 30 && r.governor.fps() == 60);
    GovernorRun limited;
    limited.pageCapacity = 19.8;
    limited.run(10, slow);
    limited.pageSeen = false;
    limited.governor.page(limited.now - 2000, 60);
    limited.run(10, slow);
    limited.running = false;
    limited.pageSeen = true;
    limited.pageCapacity = 60;
    limited.run(10, slow);
    GOV_EXPECT(limited.changes.empty());
  }
  // A useful intermediate limit is recovered quickly when raising it causes a real loss, then retried less often.
  {
    GovernorRun r;
    r.run(33, [](int cap, double) { return cap == 60 ? Plant{31, 30} : Plant{59, 13.5}; });
    GOV_EXPECT(r.governor.fps() == 45 && r.changes.size() == 7);
    if (r.changes.size() == 7) {
      GOV_EXPECT(r.changes[1].second.toFps == 60 && r.changes[2].second.toFps == 45);
      GOV_EXPECT(r.changes[2].first - r.changes[1].first < 1600);
      // Each failed retry doubles the wait before the next.
      GOV_EXPECT(r.changes[5].first - r.changes[4].first > 1.8 * (r.changes[3].first - r.changes[2].first));
    }
  }
  // Recovery may give up surplus Hz, but must not reduce the page again for a green 49 Hz.
  {
    GovernorRun r;
    r.run(8, [](int cap, double) { return cap == 60 ? Plant{31, 30} : Plant{59, 13.5}; });
    r.run(20, [](int, double) { return Plant{49, 13.5}; });
    GOV_EXPECT(r.changes.size() == 2 && r.governor.fps() == 60);
  }
  // Each rung buys more hand updates. A later healthy stream above the former 10 ms ceiling must recover all the way.
  const auto overloaded = [](int cap, double) {
    if (cap == 60) return Plant{27, 30};
    if (cap == 45) return Plant{31, 30};
    if (cap == 30) return Plant{36, 25};
    return Plant{40, 20};
  };
  for (const Plant healthy : {Plant{59, 13.5}, Plant{59, 8}, Plant{30, 8}}) {
    GovernorRun r;
    r.governor.setTuning({20, 45});
    r.run(14, overloaded);
    GOV_EXPECT(r.changes.size() == 3 && r.governor.fps() == 20 && r.governor.describe().find("20 fps") == 0);
    r.run(25, [healthy](int, double) { return healthy; });
    GOV_EXPECT(r.changes.size() == 6 && r.governor.fps() == 60);
    if (r.changes.size() == 6) {
      GOV_EXPECT(r.changes[3].second.toFps == 30 && r.changes[4].second.toFps == 45 && r.changes[5].second.toFps == 60);
    }
  }
  // The owner found 20 fps too low to look at: by default the same load stops at 30 fps, a 45 fps floor only moves
  // between 60 and 45, and a floor between rungs is a rung of its own.
  {
    GovernorRun r;
    r.run(14, overloaded);
    GOV_EXPECT(r.changes.size() == 2 && r.governor.fps() == 30);
    GovernorRun floor45;
    floor45.governor.setTuning({45, 45});
    floor45.run(21, overloaded);
    GOV_EXPECT(!floor45.changes.empty() && floor45.governor.fps() == 45);
    for (const auto& change : floor45.changes) GOV_EXPECT(change.second.toFps == 60 || change.second.toFps == 45);
    GovernorRun floor40;
    floor40.governor.setTuning({40, 45});
    floor40.run(14, overloaded);
    GOV_EXPECT(floor40.changes.size() == 2 && floor40.governor.fps() == 40);
  }
  // The tracking target is how hard it works for tracking: at 30 Hz a busy 31 Hz tracker is ready enough; at 60 Hz a
  // busy 50 Hz tracker is not, and the 45 fps rung that lifts it to 62 Hz is kept.
  {
    GovernorRun relaxed;
    relaxed.governor.setTuning({30, 30});
    relaxed.run(30, [](int, double) { return Plant{31, 30}; });
    GOV_EXPECT(relaxed.changes.empty());
    GovernorRun eager;
    eager.governor.setTuning({30, 60});
    eager.run(6, [](int cap, double) { return cap == 60 ? Plant{50, 13.5} : Plant{62, 10}; });
    GOV_EXPECT(!eager.changes.empty() && eager.changes[0].second.toFps == 45 && eager.governor.fps() == 45);
  }
  // The rate step is how gently it cuts: with a 5 fps step a tracker gaining 5 Hz per cut walks 60, 55, 50 to the 45 fps
  // floor, where the default 15 fps step goes straight from 60 to 45.
  {
    const auto smooth = [](int cap, double) { return Plant{87.0 - cap, 20}; };
    GovernorRun gentle;
    gentle.governor.setTuning({45, 45, 5});
    gentle.run(19, smooth);
    GOV_EXPECT(gentle.changes.size() == 3 && gentle.governor.fps() == 45);
    if (gentle.changes.size() == 3) {
      GOV_EXPECT(gentle.changes[0].second.toFps == 55 && gentle.changes[1].second.toFps == 50 && gentle.changes[2].second.toFps == 45);
    }
    GovernorRun coarse;
    coarse.governor.setTuning({45, 45});
    coarse.run(9, smooth);
    GOV_EXPECT(coarse.changes.size() == 1 && coarse.changes[0].second.toFps == 45);
  }
  // A new floor, target or step applies at once from the full rate with fresh timing; the same values again change
  // nothing, and values outside the steppers' range are held to it.
  {
    GovernorRun r;
    r.governor.setTuning({20, 45});
    r.run(14, overloaded);
    GOV_EXPECT(r.governor.fps() == 20);
    r.governor.setTuning({20, 45});
    GOV_EXPECT(r.governor.fps() == 20);
    r.governor.setTuning({45, 45});
    GOV_EXPECT(r.governor.fps() == 60 && r.governor.describe() == "60 fps, no tracker");
    r.governor.setTuning({5, 99, 1});
    GOV_EXPECT(r.governor.tuning() == (framegov::Tuning{20, 60, 5}));
    r.governor.setTuning({5, 99, 40});
    GOV_EXPECT(r.governor.tuning() == (framegov::Tuning{20, 60, 15}));
  }
  // Live comparison must restore the full limit and forget pressure without needing a new provider start event.
  {
    GovernorRun r;
    r.governor.setTuning({20, 45});
    r.run(14, overloaded);
    GOV_EXPECT(r.governor.fps() == 20);
    r.governor.setEnabled(false);
    GOV_EXPECT(!r.governor.enabled() && r.governor.fps() == 60);
    r.run(5, overloaded);
    GOV_EXPECT(r.governor.fps() == 60);
    r.governor.setEnabled(true);
    GOV_EXPECT(r.governor.enabled() && r.governor.describe() == "60 fps, no tracker");
    for (int i = 0; i < 140; ++i) {
      r.now += 1000.0 / 27;
      r.governor.page(r.now, 60);
      r.governor.inference(0, r.now, 30);
      r.governor.publication(0, r.now, r.now - 30, 27);
      r.governor.tick(r.now, nullptr);
      if (i == 40) GOV_EXPECT(r.governor.fps() == 60);
    }
    GOV_EXPECT(r.governor.fps() == 45);
  }
  // A 30 fps camera is slow without being GPU-bound (8 ms inference, 24% busy): never a step.
  {
    GovernorRun r;
    r.run(30, [](int, double) { return Plant{30.0, 8.0}; });
    GOV_EXPECT(r.changes.empty());
  }
  // A tracker that stalls (no results) is not a slow tracker; one that is gone releases the page after 3 s.
  {
    GovernorRun r;
    r.run(4, overloaded);
    GOV_EXPECT(r.governor.fps() < 60);
    const size_t n = r.changes.size();
    r.run(2, [](int, double) { return Plant{0.0, 0.0}; });
    GOV_EXPECT(r.changes.size() == n);
    r.run(2, [](int, double) { return Plant{0.0, 0.0}; });
    GOV_EXPECT(r.governor.fps() == 60 && !r.changes.empty() && r.changes.back().second.text.find("tracker idle") != std::string::npos);
  }
  // A live 8 Hz tracker with 120 ms inferences is slow, not stalled: it steps down. A 1 Hz trickle and a stall do not.
  {
    GovernorRun r;
    r.run(5, [](int, double) { return Plant{8.0, 120.0}; });
    GOV_EXPECT(r.governor.fps() < 60 && !r.changes.empty() && r.changes[0].second.text.find("tracking 8 fps") != std::string::npos);
    GovernorRun trickle;
    trickle.run(20, [](int, double) { return Plant{1.0, 120.0}; });
    GOV_EXPECT(trickle.changes.empty());
  }
  // Two inputs: a busy 27 Hz tracker is not hidden by a healthy 30 Hz one, and two healthy inputs change nothing.
  {
    GovernorRun r;
    r.runSources(5, 2, [](uint32_t id, int, double) { return id == 0 ? Plant{27.0, 30.0} : Plant{30.0, 8.0}; });
    GOV_EXPECT(r.governor.fps() < 60 && !r.changes.empty() && r.changes[0].second.text.find(", input 0") != std::string::npos);
    GovernorRun healthy;
    healthy.runSources(20, 2, [](uint32_t id, int, double) { return id == 0 ? Plant{59.0, 8.0} : Plant{30.0, 8.0}; });
    GOV_EXPECT(healthy.changes.empty());
  }
  // Headroom must be continuous: a 2.5 s dropout (shorter than the 3 s idle release) in the middle of a hold restarts it.
  {
    GovernorRun r;
    r.run(8, [](int cap, double) { return cap == 60 ? Plant{27, 30} : Plant{59, 8}; });
    GOV_EXPECT(r.governor.fps() == 45);
    const size_t n = r.changes.size();
    r.run(1, [](int, double) { return Plant{59.0, 8.0}; });
    r.run(2.5, [](int, double) { return Plant{0.0, 0.0}; });
    r.run(1.2, [](int, double) { return Plant{59.0, 8.0}; });
    GOV_EXPECT(r.changes.size() == n);  // The hold cannot span a dropout.
    r.run(2.5, [](int, double) { return Plant{59.0, 8.0}; });
    GOV_EXPECT(r.changes.size() == n + 1 && r.governor.fps() == 60);
  }
  // A cut is judged on a window that must be continuous: a 2.5 s dropout (shorter than the 3 s idle release) inside it ends
  // the cut as no benefit, and healthy tracking afterwards starts no new one.
  {
    GovernorRun r;
    r.run(4, [](int cap, double) { return cap == 60 ? Plant{27, 30} : Plant{59, 8}; });
    GOV_EXPECT(r.governor.fps() == 45 && r.changes.size() == 1);
    r.run(1, [](int, double) { return Plant{59.0, 8.0}; });
    r.run(2.5, [](int, double) { return Plant{0.0, 0.0}; });
    r.run(1.2, [](int, double) { return Plant{59.0, 8.0}; });
    GOV_EXPECT(r.changes.size() == 2 && r.governor.fps() == 60 && r.changes[1].second.text.find("no tracking benefit") != std::string::npos);
    r.run(10, [](int, double) { return Plant{59.0, 8.0}; });
    GOV_EXPECT(r.changes.size() == 2);
  }
  // No tracker at all: nothing to govern.
  {
    GovernorRun r;
    r.run(10, [](int, double) { return Plant{0.0, 0.0}; });
    GOV_EXPECT(r.changes.empty() && r.governor.describe() == "60 fps, no tracker");
  }
}


// ---- host-driven page frames. Source: Sync render with tracking starts one page frame per tracking pass once tracking is
// starved, and otherwise the frames come at the render limit's rate (60 Hz), with no tracker too. The run steps a 1 ms
// clock and looks for a due frame every wakeMs. The tracker model gives the time between pass ends for each mode, so a test can state
// what following does to tracking: the measured heavy 4K case is 41 Hz beside a 10.5 ms frame with passes of 19 ms.
struct PacerRun {
  framepace::Pacer pacer;
  framepace::Limits limits{60, 30, 45};
  bool tracked = true;
  double passMs = 19;
  std::function<double(bool following)> period = [](bool) { return 0.0; };  // 0: no tracker
  double publishMs = 2;  // the hand frame follows the pass's timing event by this long
  std::vector<double> frames, passEnds, publishes;
  std::vector<bool> afterPass;  // per frame: pacer.lastFrameAfterHandPass() when it started
  double followingFrom = -1, followingUntil = -1, wakeMs = 1;
  double stallEvery = 0, stallMs = 0;  // the loop does not look for stallMs at the start of every stallEvery
  std::vector<double> followingStarts, followingEnds;
  double cutTrialFrom = -1, cutTrialTo = -1;  // limits.cutTrial is set in [from, to)
  double baseline = -1;                        // the governor's baseline for the input, when set
  void run(double from, double to) {
    double nextPass = period(false) > 0 ? from + 5 : 1e18, publishAt = 1e18;
    bool wasFollowing = pacer.following();
    for (double now = from; now < to; now += 1) {
      if (now >= nextPass) {
        pacer.passTimed(now, passMs);
        passEnds.push_back(now);
        publishAt = publishMs < 0 ? 1e18 : now + publishMs;
        nextPass = (nextPass < 1e17 ? nextPass : now) + period(pacer.following());
      }
      if (now >= publishAt) {
        pacer.passPublished();
        publishes.push_back(now);
        publishAt = 1e18;
      }
      const bool stalled = stallEvery > 0 && std::fmod(now, stallEvery) < stallMs;
      if (baseline >= 0) pacer.setBaselines({{0, baseline}});
      limits.cutTrial = now >= cutTrialFrom && now < cutTrialTo;
      if (!stalled && std::fmod(now, wakeMs) == 0 && pacer.due(now, tracked, limits)) frames.push_back(now), afterPass.push_back(pacer.lastFrameAfterHandPass());
      if (pacer.following() && followingFrom < 0) followingFrom = now;
      if (pacer.following() != wasFollowing) {
        wasFollowing = pacer.following();
        if (wasFollowing) followingStarts.push_back(now);
        else followingEnds.push_back(now);
      }
      if (!pacer.following() && followingFrom >= 0 && followingUntil < 0) followingUntil = now;
    }
  }
  int framesIn(double from, double to) const {
    return int(std::count_if(frames.begin(), frames.end(), [&](double t) { return t >= from && t < to; }));
  }
};

static void testFramePacer() {
  {  // Tracking starved at 33 fps beside the page: after a second and a half of it, frames start when each pass's hand frame is
     // published, and tracking rises.
    PacerRun r;
    r.period = [](bool following) { return following ? 19.2 : 30.0; };
    r.run(0, 8000);
    GOV_EXPECT(r.followingFrom >= framepace::kJudgeMs + framepace::kCutFirstMs && r.followingFrom < framepace::kJudgeMs + framepace::kCutFirstMs + 600);
    GOV_EXPECT(r.followingUntil < 0);
    GOV_EXPECT(r.framesIn(0, 1000) >= 59 && r.framesIn(0, 1000) <= 61);  // the clock before it
    GOV_EXPECT(r.framesIn(6000, 7000) >= 50 && r.framesIn(6000, 7000) <= 53);  // one per pass, the page follows tracking
    int atPassEnd = 0, total = 0;
    for (double f : r.frames) {
      if (f < 6000) continue;
      ++total;
      atPassEnd += std::any_of(r.publishes.begin(), r.publishes.end(), [&](double t) { return std::abs(t - f) < 1.01; });
    }
    GOV_EXPECT(total >= 90 && atPassEnd == total);
  }
  {  // after_hand_pass source: the clock's frames are 0; once frames follow passes, each frame that a published hand frame started is 1
     // and none is lost to the 8 ms publish wait.
    PacerRun r;
    r.period = [](bool following) { return following ? 19.2 : 30.0; };
    r.run(0, 8000);
    const size_t at = size_t(std::count_if(r.frames.begin(), r.frames.end(), [&](double f) { return f < r.followingFrom; }));
    GOV_EXPECT(at >= 200 && std::none_of(r.afterPass.begin(), r.afterPass.begin() + at, [](bool b) { return b; }));
    int late = 0, flagged = 0;
    for (size_t i = 0; i < r.frames.size(); ++i)
      if (r.frames[i] >= 6000) ++late, flagged += r.afterPass[i];
    GOV_EXPECT(late >= 90 && flagged == late);
  }
  {  // The Render floor: the tracker slows to 10 Hz while frames follow passes. The rule: a frame reads 1 exactly when a hand frame was
     // published since the previous frame started; the 30 fps floor starts the others (two or three between passes), and they read 0.
    PacerRun r;
    bool slow = false;
    r.period = [&](bool following) { return slow ? 100.0 : following ? 19.2 : 30.0; };
    r.run(0, 8000);
    GOV_EXPECT(r.pacer.following());
    slow = true;
    const size_t from = r.frames.size();
    r.run(8000, 9500);
    GOV_EXPECT(r.pacer.following());
    int hand = 0, floor = 0, wrong = 0;
    for (size_t i = from + 4; i < r.frames.size(); ++i) {  // the first frames still follow the last fast passes
      const bool published = std::any_of(r.publishes.begin(), r.publishes.end(), [&](double t) { return t > r.frames[i - 1] && t <= r.frames[i]; });
      wrong += published != r.afterPass[i];
      (r.afterPass[i] ? hand : floor)++;
    }
    GOV_EXPECT(wrong == 0);
    GOV_EXPECT(hand >= 10 && floor > hand);  // both kinds of frame occur, and the floor starts more than the passes do
  }
  {  // A pass whose hand frame is never published: the frame starts after the publish wait and is 0.
    PacerRun r;
    r.publishMs = 2;
    r.period = [](bool following) { return following ? 19.2 : 30.0; };
    r.run(0, 5500);
    GOV_EXPECT(r.pacer.following());
    r.publishMs = -1;
    const size_t from = r.frames.size();
    r.run(5500, 6500);
    int flagged = 0;
    for (size_t i = from + 2; i < r.frames.size(); ++i) flagged += r.afterPass[i];
    GOV_EXPECT(r.frames.size() > from + 20 && flagged == 0);
  }
  {  // The same starved tracker, but following does not help: back to the clock after the trial, and it waits before retrying.
    PacerRun r;
    r.period = [](bool) { return 30.0; };
    r.run(0, 20000);
    GOV_EXPECT(r.followingFrom >= 1000);
    GOV_EXPECT(r.followingUntil >= r.followingFrom + 3000 && r.followingUntil < r.followingFrom + 3500);
    GOV_EXPECT(r.framesIn(r.followingUntil + 100, r.followingUntil + 1100) >= 59);
    // The first retry waits the 6 s backoff, though the tracker is starved again at once.
    GOV_EXPECT(r.followingStarts.size() >= 2 && r.followingStarts[1] >= r.followingUntil + 6000);
  }
  {  // Tracking already green (60 Hz, passes of 6 ms): the timer's rate is kept, no frame waits for a pass.
    PacerRun r;
    r.passMs = 6;
    r.period = [](bool) { return 1000.0 / 60; };
    r.run(0, 5000);
    GOV_EXPECT(r.followingFrom < 0);
    GOV_EXPECT(r.framesIn(1000, 2000) >= 59 && r.framesIn(1000, 2000) <= 61);
  }
  {  // A heavy scene that still fits (60 Hz, passes of 12 ms, busy most of the time): tracking is green, so no following.
    PacerRun r;
    r.passMs = 12;
    r.period = [](bool) { return 1000.0 / 60; };
    r.run(0, 5000);
    GOV_EXPECT(r.followingFrom < 0 && r.framesIn(2000, 3000) >= 59 && r.framesIn(2000, 3000) <= 61);
  }
  {  // A slow tracker that is not busy (a 33 Hz camera): the GPU is not the cause, frames stay on the clock.
    PacerRun r;
    r.passMs = 5;
    r.period = [](bool) { return 30.0; };
    r.run(0, 5000);
    GOV_EXPECT(r.followingFrom < 0);
    GOV_EXPECT(r.framesIn(1000, 2000) >= 59 && r.framesIn(1000, 2000) <= 61);
  }
  {  // No tracker: frames on the clock at 60 Hz, and at the render limit when it is lower.
    PacerRun r;
    r.run(0, 3000);
    GOV_EXPECT(r.followingFrom < 0 && r.framesIn(1000, 2000) >= 59 && r.framesIn(1000, 2000) <= 61);
    PacerRun capped;
    capped.limits = {30, 20, 45};
    capped.run(0, 3000);
    GOV_EXPECT(capped.framesIn(1000, 2000) >= 29 && capped.framesIn(1000, 2000) <= 31);
  }
  {  // The loop looks only every 8 ms, as when it sleeps through a coarse timer: the rate stays near the limit.
    PacerRun r;
    r.wakeMs = 8;
    r.run(0, 3000);
    GOV_EXPECT(r.framesIn(1000, 2000) >= 59 && r.framesIn(1000, 2000) <= 63);
  }
  {  // Source: a light tracked scene keeps the browser timer's 60 fps. The browser drops a host-started frame that reaches it
     // sooner than 1 / browserFrameRate() after the last one it kept, and the lab trace of a light scene showed the loop
     // waking 14 ms late now and then (30 ms between two frames, then 3 ms to the next). The clock still keeps 60 fps, and
     // no two frames come closer than the browser keeps.
    PacerRun r;
    r.passMs = 6;
    r.period = [](bool) { return 1000.0 / 60; };
    r.stallEvery = 233;  // not a multiple of the 16.7 ms interval, so the stalls land at every phase of it
    r.stallMs = 14;
    r.run(0, 4000);
    GOV_EXPECT(r.followingFrom < 0 && r.framesIn(1000, 2000) >= 59 && r.framesIn(1000, 2000) <= 61);
    double closest = 1e9;
    for (size_t k = 1; k < r.frames.size(); ++k) closest = (std::min)(closest, r.frames[k] - r.frames[k - 1]);
    GOV_EXPECT(closest >= 1000.0 / framepace::browserFrameRate(r.limits.maxFps));
  }
  {  // The switch is off: a starved tracker's passes are ignored and frames stay on the clock.
    PacerRun r;
    r.tracked = false;
    r.period = [](bool) { return 30.0; };
    r.run(0, 5000);
    GOV_EXPECT(r.followingFrom < 0 && r.framesIn(3000, 4000) >= 59 && r.framesIn(3000, 4000) <= 61);
  }
  {  // The render limit holds while following: passes at 200 Hz start no more frames than the limit.
    PacerRun r;
    r.limits = {30, 20, 45};
    r.period = [](bool following) { return following ? 5.0 : 30.0; };
    r.run(0, 7000);
    GOV_EXPECT(r.followingFrom >= 0 && r.framesIn(6000, 7000) >= 29 && r.framesIn(6000, 7000) <= 31);
  }
  {  // The render target holds while following: when passes slow down, no gap between frames exceeds 1/target seconds.
    PacerRun r;
    r.period = [](bool following) { return following ? 100.0 : 30.0; };
    r.run(0, 8000);
    GOV_EXPECT(r.followingFrom >= 0);
    double widest = 0;
    for (size_t k = 1; k < r.frames.size(); ++k)
      if (r.frames[k - 1] > r.followingFrom + 500 && r.frames[k] < r.followingFrom + 2500) widest = (std::max)(widest, r.frames[k] - r.frames[k - 1]);
    GOV_EXPECT(widest > 0 && widest <= 1000.0 / 30 + 1);
  }
  {  // The tracker stops while frames follow it: a quarter second later they follow the clock again.
    PacerRun r;
    r.period = [](bool following) { return following ? 19.2 : 30.0; };
    r.run(0, 5000);
    GOV_EXPECT(r.pacer.following());
    r.period = [](bool) { return 0.0; };
    r.run(5000, 5400);
    GOV_EXPECT(!r.pacer.following());  // the trial is not over yet, so this is the idle fallback
    r.run(5400, 7000);
    GOV_EXPECT(r.framesIn(6000, 7000) >= 59 && r.framesIn(6000, 7000) <= 61);
  }
  {  // Tracking at the camera's full rate for five seconds while following: the clock is tried again.
    PacerRun r;
    r.period = [](bool following) { return following ? 1000.0 / 60 : 30.0; };
    r.run(0, 20000);
    GOV_EXPECT(r.followingUntil > 0 && r.followingUntil < 10000);
  }
  {  // The log line's rates: 50 passes of 19 ms in one second, and the frames that the clock started meanwhile.
    PacerRun r;
    r.period = [](bool) { return 20.0; };
    r.run(0, 1000);
    framepace::Report report;
    GOV_EXPECT(!r.pacer.report(0, 1000, &report));  // the first call only opens the window
    GOV_EXPECT(r.pacer.report(1000, 500, &report));
    GOV_EXPECT(report.passes == 50 && std::abs(report.passMs - 19) < 0.01 && report.frames >= 59);
  }
}

// Two trackers, source: the pacer judges each input as the governor does. A 30 Hz tracker that is busy is starved
// beside a healthy 60 Hz one, and two starved 30 Hz trackers are not one 60 Hz tracker.
static void testFramePacerInputs() {
  const auto drive = [](framepace::Pacer& pacer, double periodA, double msA, double periodB, double msB, double to,
                        std::vector<double>* frames, std::vector<double>* endsA, std::vector<double>* endsB) {
    double nextA = 5, nextB = 7;
    for (double now = 0; now < to; now += 1) {
      if (now >= nextA) { pacer.passTimed(now, msA, 0); pacer.passPublished(0); endsA->push_back(now); nextA = now + periodA * (pacer.following() ? 0.64 : 1.0); }  // following gives the tracker its GPU
      if (now >= nextB) { pacer.passTimed(now, msB, 1); pacer.passPublished(1); endsB->push_back(now); nextB = now + periodB; }
      if (pacer.due(now, true, {60, 30, 45})) frames->push_back(now);
    }
  };
  const auto nearEnd = [](const std::vector<double>& ends, double t) {
    return std::any_of(ends.begin(), ends.end(), [&](double e) { return std::abs(e - t) < 1.01; });
  };
  {  // Busy 30 Hz input beside a healthy 60 Hz one: it is the busy input's passes that start frames.
    framepace::Pacer pacer;
    std::vector<double> frames, endsA, endsB;
    drive(pacer, 30.0, 19, 1000.0 / 60, 4, 8000, &frames, &endsA, &endsB);
    GOV_EXPECT(pacer.following());
    int total = 0, atBusy = 0;
    for (double f : frames) {
      if (f < 6000) continue;
      ++total;
      atBusy += nearEnd(endsA, f);
    }
    GOV_EXPECT(total >= 50 && atBusy == total);
  }
  {  // Two busy 30 Hz inputs: together 60 Hz, but each is starved on its own, so frames follow.
    framepace::Pacer pacer;
    std::vector<double> frames, endsA, endsB;
    drive(pacer, 30.0, 19, 30.0, 19, 5000, &frames, &endsA, &endsB);
    GOV_EXPECT(pacer.following());
  }
  {  // The input being followed stops while the other keeps running: back to the clock.
    framepace::Pacer pacer;
    double nextA = 5, nextB = 7;
    for (double now = 0; now < 9000; now += 1) {
      if (now >= nextA && now < 6000) { pacer.passTimed(now, 19, 0); pacer.passPublished(0); nextA = now + 30; }
      if (now >= nextB) { pacer.passTimed(now, 4, 1); pacer.passPublished(1); nextB = now + 1000.0 / 60; }
      pacer.due(now, true, {60, 30, 45});
      if (now == 5900) GOV_EXPECT(pacer.following());
    }
    GOV_EXPECT(!pacer.following());
  }
}

// The governor holds new cuts while the pacer tries to follow a tracker, since following may make tracking green with
// the page at full rate. Source: the Sync render with tracking change's requirement that the governor holds meanwhile.
static void testGovernorHold() {
  const auto overloaded = [](int cap, double) { return cap == 60 ? std::pair<double, double>{27, 30} : std::pair<double, double>{36, 25}; };
  GovernorRun held;
  held.hold = true;
  held.run(10, overloaded);
  GOV_EXPECT(held.changes.empty() && held.governor.fps() == 60);
  held.hold = false;
  held.run(10, overloaded);
  GOV_EXPECT(!held.changes.empty() && held.governor.fps() < 60);
}


// ---- Sync on against Sync off, on a proxy of the 4K rig. One GPU serves page frames and tracking passes in the order they
// are submitted. The tracker is like a camera hand tracker plugin: a pass is three model runs on the GPU with CPU steps between them;
// it sends its timing event when the last one ends, and the hand frame follows a moment later; it takes the newest camera frame
// and starts its next pass at once when a frame arrived during the pass, which is every pass that ends late. At most two page
// frames wait for the GPU, as with the browser's frame latency.
struct SyncRig {
  explicit SyncRig(bool on, framegov::Tuning t = {45, 60, 10}) : syncOn(on), tuning(t) {
    governor.setTuning(t);
    governor.running(0, true);
  }
  struct Job { double left; bool page; };
  bool syncOn;
  framegov::Tuning tuning;
  framegov::Governor governor;
  framepace::Pacer pacer;
  double frameGpuMs = 10, chunkGpuMs = 3.5, cpuMs = 1, cameraMs = 1000.0 / 60, publishMs = 2;
  double now = 0;
  std::vector<double> passEnds, frameEnds;
  std::vector<std::pair<double, framegov::Change>> changes;
  std::vector<bool> followingAt;  // per second of the run: frames followed passes at its end

  void run(double seconds) {
    const double end = now + seconds * 1000;
    for (; now < end; now += 1) step();
  }
  // Tracking and page fps over [from, to) ms.
  double trackingFps(double from, double to) const { return rate(passEnds, from, to); }
  double pageFps(double from, double to) const { return rate(frameEnds, from, to); }

 private:
  static double rate(const std::vector<double>& ends, double from, double to) {
    return std::count_if(ends.begin(), ends.end(), [&](double t) { return t >= from && t < to; }) * 1000.0 / (to - from);
  }
  void step() {
    if (now >= nextCamera) { camera = now; nextCamera += cameraMs; }
    tracker();
    if (now >= publishAt) {
      const double fps = rate(passEnds, now - 1000, now);
      governor.publication(0, now, passStart, fps);
      pacer.passPublished();
      publishAt = 1e18;
    }
    page();
    if (!gpu.empty() && (gpu.front().left -= 1) <= 0) {
      if (gpu.front().page) { frameEnds.push_back(now); --framesQueued; }
      else chunkDone = true;
      gpu.pop_front();
    }
  }
  void tracker() {
    if (state == Wait) {
      if (camera <= used) return;
      used = camera, passStart = now, chunk = 0, state = Cpu, cpuLeft = cpuMs;
    }
    if (state == Cpu && --cpuLeft <= 0) {
      if (chunk < 3) { gpu.push_back({chunkGpuMs, false}); chunkDone = false; state = Gpu; }
      else {
        passEnds.push_back(now);
        governor.inference(0, now, now - passStart);
        pacer.passTimed(now, now - passStart);
        publishAt = now + publishMs;
        state = Wait;
      }
    } else if (state == Gpu && chunkDone) {
      chunkDone = false;
      ++chunk, state = Cpu, cpuLeft = cpuMs;
    }
  }
  void page() {
    if (!syncOn) {
      if (now >= clockNext && framesQueued < 2) { startFrame(); clockNext += 1000.0 / 60; }
      return;
    }
    if (now >= nextPageReport) {
      governor.page(now, rate(frameEnds, now - 1000, now));
      nextPageReport = now + 500;
    }
    framegov::Change c;
    if (governor.tick(now, &c, framegov::Pacing{pacer.following(), pacer.holdsCuts()})) changes.push_back({now, c});
    pacer.setBaselines(governor.baselines());
    framepace::Limits limits{governor.fps(), tuning.floorFps, tuning.targetHz, governor.judging()};
    if (framesQueued < 2 && pacer.due(now, true, limits)) startFrame();
  }
  void startFrame() { gpu.push_back({frameGpuMs, true}); ++framesQueued; }

  enum State { Wait, Cpu, Gpu } state = Wait;
  std::deque<Job> gpu;
  double camera = -1, used = -1, nextCamera = 0, passStart = 0, cpuLeft = 0, publishAt = 1e18, clockNext = 0, nextPageReport = 0;
  int chunk = 0, framesQueued = 0;
  bool chunkDone = false;
};

// ---- Sync on never leaves tracking below Sync off
static void testSyncNeverWorse() {
  using Plant = std::pair<double, double>;
  // A 4K case: Render 45, Tracking 60, Rate step 10. With a drawing page tracking never reaches 60, so the page
  // settles at 50 or 45 fps, where tracking gains, never below the Render floor.
  {
    SyncRig off(false), on(true);
    off.run(40);
    on.run(90);
    const double offFps = off.trackingFps(15000, 40000);
    GOV_EXPECT(offFps > 25 && offFps < 35);  // the clock at 60 fps starves the tracker on this rig
    GOV_EXPECT(on.trackingFps(60000, 90000) >= offFps + 4);
    GOV_EXPECT(on.governor.fps() == 50 || on.governor.fps() == 45);
    for (const auto& change : on.changes) GOV_EXPECT(change.second.toFps >= 45);
    GOV_EXPECT(on.pageFps(60000, 90000) >= 45 - 1);
  }
  // Following alone (no page-rate cut is possible with the Render floor at 60) must not lower tracking either. On this rig
  // following the hand frames costs 1 fps; the trial sees it does not beat the clock and goes back.
  {
    SyncRig off(false, {60, 60, 10}), on(true, {60, 60, 10});
    off.run(40);
    on.run(90);
    GOV_EXPECT(on.trackingFps(30000, 90000) >= off.trackingFps(15000, 40000) - 0.5);
    GOV_EXPECT(on.governor.fps() == 60);
  }
  // A gentler Rate step and Tracking 45 settle on the Render floor and gain too.
  {
    SyncRig off(false, {45, 45, 15}), on(true, {45, 45, 15});
    off.run(40);
    on.run(90);
    GOV_EXPECT(on.trackingFps(60000, 90000) >= off.trackingFps(15000, 40000) + 4);
  }
  // A light scene fits beside the page: nothing changes, and frames stay on the clock.
  {
    SyncRig on(true);
    on.frameGpuMs = 2;
    on.run(30);
    GOV_EXPECT(on.changes.empty() && on.governor.fps() == 60 && !on.pacer.following());
    GOV_EXPECT(on.trackingFps(10000, 30000) >= 55 && on.pageFps(10000, 30000) >= 59);
  }
  // Tracking above 58 fps counts as reached at 58, for Tracking 60: a busy tracker at 58.5 fps is no pressure for the governor
  // or the pacer, where 57 fps is.
  {
    GovernorRun reached;
    reached.governor.setTuning({30, 60, 10});
    reached.run(30, [](int, double) { return Plant{58.5, 13.5}; });
    GOV_EXPECT(reached.changes.empty() && reached.governor.fps() == 60);
    GovernorRun short57;
    short57.governor.setTuning({30, 60, 10});
    short57.run(10, [](int, double) { return Plant{57.0, 13.5}; });
    GOV_EXPECT(!short57.changes.empty());
    PacerRun r;
    r.limits = {60, 30, 60};
    r.passMs = 14;
    r.period = [](bool) { return 1000.0 / 58.5; };
    r.run(0, 10000);
    GOV_EXPECT(r.followingFrom < 0);
    PacerRun starved;
    starved.limits = {60, 30, 60};
    starved.passMs = 14;
    starved.period = [](bool) { return 1000.0 / 57; };
    starved.run(0, 10000);
    GOV_EXPECT(starved.followingFrom >= 0);
  }
}

// The baseline is the tracking fps with the page at the full limit and frames on the clock, read over a clean 3 s window.
static void testGovernorBaseline() {
  using Plant = std::pair<double, double>;
  {
    GovernorRun r;
    r.run(2.5, [](int, double) { return Plant{33, 30}; });
    GOV_EXPECT(!r.governor.baseline(0).has_value() && r.changes.empty());  // not before three seconds, and no cut without it
    r.run(1.5, [](int, double) { return Plant{33, 30}; });
    GOV_EXPECT(r.governor.baseline(0).has_value() && std::abs(*r.governor.baseline(0) - 33) < 1);
    r.run(10, [](int cap, double) { return cap == 60 ? Plant{33, 30} : Plant{41, 25}; });
    GOV_EXPECT(r.governor.fps() < 60 && std::abs(*r.governor.baseline(0) - 33) < 1);  // kept while the cut stands
  }
  // A cut that ends below the baseline is undone, though its tail looks fresher: Sync on never gives less than Sync off.
  {
    const auto plant = [](double cutFps) {
      return [cutFps](int cap, double) { return cap == 60 ? std::pair<double, double>{40, 30} : std::pair<double, double>{cutFps, 20}; };
    };
    GovernorRun below;
    below.governor.setTuning({45, 60, 15});
    below.run(11, plant(38.5));
    GOV_EXPECT(below.changes.size() == 2 && below.governor.fps() == 60);
    if (below.changes.size() == 2) GOV_EXPECT(below.changes[1].second.text.find("no tracking benefit") != std::string::npos);
    GovernorRun kept;
    kept.governor.setTuning({45, 60, 15});
    kept.run(11, plant(39.5));
    GOV_EXPECT(kept.changes.size() == 1 && kept.governor.fps() == 45);
  }
  // A live tuning change clears the baselines while following is kept. The pacer's clock probe is long enough for the governor
  // to read a new one, so the first cut is not locked out until following fails.
  {
    const auto plant = [](int, double) { return std::pair<double, double>{33, 30}; };
    const auto probe = [&](double ms) {
      GovernorRun r;
      r.run(4, plant);
      r.governor.setTuning({45, 60, 15});
      r.following = true;
      r.run(10, plant);
      GOV_EXPECT(!r.governor.baseline(0).has_value());
      r.following = false;
      r.hold = true;
      r.run(ms / 1000, plant);
      return r.governor.baseline(0).has_value();
    };
    GOV_EXPECT(probe(framepace::kJudgeMs + framepace::kBaselineSampleMs));
    GOV_EXPECT(!probe(framepace::kJudgeMs));
  }
  // The pacer holds a clock reading of its own and the baseline from the governor: a following mode that ends below it is
  // undone even when it beats the clock.
  {
    PacerRun r;
    r.baseline = 55;
    r.period = [](bool following) { return following ? 19.2 : 30.0; };
    r.run(0, 9000);
    GOV_EXPECT(!r.followingStarts.empty() && !r.followingEnds.empty());
    if (!r.followingEnds.empty()) GOV_EXPECT(r.followingEnds[0] >= r.followingStarts[0] + 3000 && r.followingEnds[0] < r.followingStarts[0] + 3500);
    PacerRun lower;
    lower.baseline = 45;
    lower.period = [](bool following) { return following ? 19.2 : 30.0; };
    lower.run(0, 9000);
    GOV_EXPECT(lower.followingEnds.empty());
  }
}

// ---- Following: the frame starts at the hand frame, a kept mode is rechecked every 15 s, nothing overlaps a cut's window.
static void testFollowingGuard() {
  {  // The page frame starts when the hand frame is published, not at the timing event before it.
    PacerRun r;
    r.publishMs = 3;
    r.period = [](bool following) { return following ? 19.2 : 30.0; };
    r.run(0, 8000);
    int total = 0, atPublish = 0, atTiming = 0;
    for (double f : r.frames) {
      if (f < 5000) continue;
      ++total;
      atPublish += std::any_of(r.publishes.begin(), r.publishes.end(), [&](double t) { return std::abs(t - f) < 1.01; });
      atTiming += std::any_of(r.passEnds.begin(), r.passEnds.end(), [&](double t) { return std::abs(t - f) < 1.01; });
    }
    GOV_EXPECT(total >= 50 && atPublish == total && atTiming == 0);
  }
  {  // A pass that never publishes a hand frame still gets its page frame, a moment after its timing event.
    PacerRun r;
    r.publishMs = -1;
    r.period = [](bool following) { return following ? 19.2 : 30.0; };
    r.run(0, 8000);
    int total = 0, late = 0;
    for (double f : r.frames) {
      if (f < 5000) continue;
      ++total;
      late += std::any_of(r.passEnds.begin(), r.passEnds.end(), [&](double t) { return std::abs(t + framepace::kPublishWaitMs - f) < 1.01; });
    }
    GOV_EXPECT(total >= 50 && late == total);
  }
  {  // A kept mode is measured against the clock again every 15 s: three seconds back on the clock, then following resumes.
    PacerRun r;
    r.period = [](bool following) { return following ? 19.2 : 30.0; };
    r.run(0, 50000);
    GOV_EXPECT(r.followingStarts.size() >= 3 && r.followingEnds.size() >= 2);
    if (r.followingStarts.size() >= 3 && r.followingEnds.size() >= 2) {
      GOV_EXPECT(r.followingEnds[0] - r.followingStarts[0] >= 15000 && r.followingEnds[0] - r.followingStarts[0] < 19000);
      // The clock reading outlasts the governor's 200 ms sampling, so the governor can read a clean 3 s baseline in it.
      GOV_EXPECT(r.followingStarts[1] - r.followingEnds[0] >= framepace::kJudgeMs + framepace::kBaselineSampleMs && r.followingStarts[1] - r.followingEnds[0] < 4100);
    }
  }
  {  // Following ends when a recheck shows it no longer beats the clock: the tracker's fps no longer depends on the frames.
    PacerRun r;
    r.period = [&r](bool following) { return following && r.passEnds.size() < 400 ? 19.2 : 30.0; };
    r.run(0, 45000);
    GOV_EXPECT(r.followingStarts.size() >= 2 && !r.followingEnds.empty());
    GOV_EXPECT(r.followingStarts.size() <= 3);
  }
  {  // The governor judging a cut holds off the following trial; it starts when the judgment ends. Waiting to follow holds no cut.
    PacerRun r;
    r.cutTrialFrom = 0;
    r.cutTrialTo = 9000;
    r.period = [](bool) { return 30.0; };
    r.run(0, 12000);
    GOV_EXPECT(r.followingFrom >= 9000 && r.followingFrom < 12000);
    PacerRun waiting;
    waiting.period = [](bool following) { return following ? 19.2 : 30.0; };
    waiting.run(0, 2800);
    GOV_EXPECT(!waiting.pacer.following() && !waiting.pacer.holdsCuts());
    waiting.run(2800, 5000);
    GOV_EXPECT(waiting.pacer.following() && waiting.pacer.holdsCuts());  // inside its first window
    waiting.run(5000, 8000);
    GOV_EXPECT(waiting.pacer.following() && !waiting.pacer.holdsCuts());  // kept: the governor may cut again
  }
}

// ---- present path. Intent (XR2-617, check 10 on PC: present to sync 32.6 -> 16.5 ms): the next-refresh present is what a run
// with a hand input shown on a display and Sync render with tracking off gets unless it is started with --present-next-refresh=off,
// which keeps the blocking Present for that run; every other run keeps the path it had.
static void testPresentPath() {
  presentgate::Path handRun;
  handRun.handInput = true;
  GOV_EXPECT(handRun.wantsWaitable() && handRun.onPaint(true));  // the default for a hand run with Sync off
  GOV_EXPECT(std::string(handRun.describe(true)).rfind("at the next display refresh", 0) == 0);
  GOV_EXPECT(!handRun.onPaint(false));  // a swap chain that could not be made waitable keeps the blocking Present...
  GOV_EXPECT(std::string(handRun.describe(false)).find("could not be made waitable") != std::string::npos);  // ...and says so

  presentgate::Path off = handRun;
  off.option = false;  // --present-next-refresh=off
  GOV_EXPECT(!off.wantsWaitable() && !off.onPaint(false));
  GOV_EXPECT(std::string(off.describe(false)).find("--present-next-refresh=off: Present blocks") != std::string::npos);
  GOV_EXPECT(std::string(off.describe(false)).find("next display refresh") == std::string::npos);  // check 10 reads the off run as off

  presentgate::Path sync = handRun;
  sync.syncOn = true;  // Sync on at launch presents on the host's own clock with or without the option
  GOV_EXPECT(sync.wantsWaitable() && !sync.onPaint(true));
  sync.option = false;
  GOV_EXPECT(sync.wantsWaitable() && !sync.onPaint(true));

  presentgate::Path noHands;  // no tracker to follow: the browser's timer and a blocking Present
  GOV_EXPECT(!noHands.wantsWaitable() && !noHands.onPaint(false));
  GOV_EXPECT(std::string(noHands.describe(false)).find("needs a hand input shown on a display") != std::string::npos);
  noHands.syncOn = true;
  GOV_EXPECT(!noHands.wantsWaitable());

  presentgate::Path hidden = handRun;
  hidden.background = true;  // the hidden diagnostic renderer is not shown on a display
  GOV_EXPECT(!hidden.wantsWaitable());
  presentgate::Path icon = handRun;
  icon.iconRender = true;
  GOV_EXPECT(!icon.wantsWaitable());
  icon.syncOn = true;
  GOV_EXPECT(!icon.wantsWaitable());
}

// ---- present gate (the next-refresh present). Intent: a picture goes out at the first free slot after its paint, never after
// a blocking wait, and a display that gets no new picture still gets a Present within one refresh (60 Hz: 16.7 ms).
static void testPresentGate() {
  constexpr double kRefresh = 1000.0 / 60;
  {
    presentgate::Gate gate(kRefresh);
    gate.presented(1000);
    gate.paints(1);
    GOV_EXPECT(!gate.due(1005));  // a new picture, but the swap chain has no free slot
    gate.slotOpened(1010);
    GOV_EXPECT(gate.due(1010));  // as soon as a slot opens
    gate.presented(1010);
    GOV_EXPECT(!gate.due(1011));  // one Present per slot
  }
  {
    presentgate::Gate gate(kRefresh);
    gate.presented(1000);
    gate.slotOpened(1016.7);
    GOV_EXPECT(!gate.due(1020));  // free slot, nothing new to show: wait for the paint, not for the refresh
    gate.paints(1);
    GOV_EXPECT(gate.due(1020));  // the paint lands 3.3 ms after the slot opened and goes out at once
  }
  {
    presentgate::Gate gate(kRefresh);
    gate.presented(1000);
    gate.slotOpened(1016.7);
    GOV_EXPECT(!gate.due(1016.7 + kRefresh - 0.5));
    GOV_EXPECT(gate.due(1016.7 + kRefresh));  // no paint for a whole refresh: the old picture goes out again
  }
  {
    presentgate::Gate gate(kRefresh);
    gate.presented(1000);
    gate.paints(3);
    gate.paints(4);
    gate.paints(5);  // three paints before the slot opens show as one Present
    gate.slotOpened(1012);
    GOV_EXPECT(gate.due(1012));
    gate.presented(1012);
    gate.slotOpened(1029);
    GOV_EXPECT(!gate.due(1029));  // the paints were shown with the last Present
  }
  {
    presentgate::Gate gate(kRefresh);
    gate.presented(1000);
    GOV_EXPECT(!gate.due(1050));  // a hidden window never opens a slot...
    GOV_EXPECT(gate.due(1100));   // ...and still gets a Present every 100 ms
  }
  {
    // XR2-593: a Present without a slot signal queued a picture ahead of the next, doubling present to sync.
    presentgate::Gate gate(kRefresh);
    GOV_EXPECT(gate.due(5000));          // the first pass is forced (nothing presented yet)...
    GOV_EXPECT(!gate.mayPresent());      // ...but has no slot signal, so it presents nothing
    gate.passedWithoutPresent(5000);
    GOV_EXPECT(!gate.due(5050));         // the forced pass is not repeated every loop turn
    GOV_EXPECT(gate.due(5100));          // a window that takes no frames still gets its pass every 100 ms
    GOV_EXPECT(!gate.mayPresent());
    gate.slotOpened(5110);
    GOV_EXPECT(gate.mayPresent());       // a Present only with the signal taken
    gate.presented(5110);
    GOV_EXPECT(!gate.mayPresent());      // and one Present per signal
  }
  {
    presentgate::Gate gate(kRefresh);
    gate.presented(1000);
    GOV_EXPECT(gate.waitMs(1000) == presentgate::kMaxIdleMs);  // the loop looks at CEF at least every 30 ms
    gate.slotOpened(1005);
    GOV_EXPECT(std::abs(gate.waitMs(1005) - kRefresh) < 1e-9);  // and when the slot has been free a refresh
    gate.paints(1);
    GOV_EXPECT(gate.waitMs(1005) == presentgate::kMaxIdleMs);
  }
}

inline int testFrameGovernors() {
  g_governorFailures = 0;
  testFrameGovernor();
  testFramePacer();
  testFramePacerInputs();
  testGovernorHold();
  testSyncNeverWorse();
  testGovernorBaseline();
  testFollowingGuard();
  testPresentPath();
  testPresentGate();
  return g_governorFailures;
}
