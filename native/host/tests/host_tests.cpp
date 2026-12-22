// Unit tests for the host's pure functions. Run: build\Release\host-tests.exe
#include <algorithm>
#include <atomic>
#include <memory>
#include <cmath>
#include <functional>
#include <cstdlib>
#include <mutex>
#include <cstring>
#include <cstdio>
#include <map>
#include <string>

#include "app_icon.h"
#include "debug_topics.h"
#include "frame_governor.h"
#include "frame_pacer.h"
#include "json_util.h"
#include "app_scheme.h"
#include "args.h"
#include "builtin_placement.h"
#include "host_channel.h"
#include "hand_profile.h"
#include "hand_recording.h"
#include "host_config.h"
#include "log.h"
#include "machine_topics.h"
#include "plugins.h"
#include "providers.h"
#include "status_report.h"
#include "xrb_plugin.h"

#include <cstddef>
#include <vector>

extern "C" size_t xrb_abi_check_c(int which);  // native/plugin-sdk/tests/abi_check.c, compiled as C

static int g_failures = 0;
#define EXPECT(cond)                                                     \
  do {                                                                   \
    if (!(cond)) {                                                       \
      std::printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond);        \
      g_failures++;                                                      \
    }                                                                    \
  } while (0)

static bool approx(float a, float b, float eps = 1e-4f) { return std::fabs(a - b) < eps; }

static void testArgs() {
  wchar_t exe[] = L"app-host.exe";
  wchar_t perspective[] = L"--camera-projection=perspective";
  wchar_t orthographic[] = L"--camera-projection=orthographic";
  wchar_t invalid[] = L"--camera-projection=parallel";
  wchar_t* perspectiveArgs[] = {exe, perspective};
  wchar_t* orthographicArgs[] = {exe, orthographic};
  wchar_t* invalidArgs[] = {exe, invalid};
  EXPECT(parseArgs(2, perspectiveArgs).cameraProjection == "perspective");
  EXPECT(parseArgs(2, orthographicArgs).cameraProjection == "orthographic");
  EXPECT(parseArgs(2, invalidArgs).cameraProjection == "perspective");
  wchar_t background[] = L"--background=on", foreground[] = L"--background=off";
  wchar_t* backgroundArgs[] = {exe, background};
  wchar_t* foregroundArgs[] = {exe, foreground};
  EXPECT(!parseArgs(1, backgroundArgs).background);
  EXPECT(parseArgs(2, backgroundArgs).background);
  EXPECT(!parseArgs(2, foregroundArgs).background);
  HostArgs diagnostic = parseArgs(2, backgroundArgs);
  diagnostic.input = "tracker"; diagnostic.display = "stereo-panel"; diagnostic.platform = "station";
  const auto selected = hostcfg::selectRoles(nlohmann::json{{"inputs", {"tracker", "mouse", "keyboard"}}, {"display", "stereo-panel"}, {"platform", "station"}}, diagnostic);
  EXPECT(selected.input == "none" && selected.inputs.empty() && selected.display == "desktop" && selected.platform.empty());
  EXPECT(!selected.mouse && !selected.keyboard);
  wchar_t governorOff[] = L"--frame-governor=off", governorOn[] = L"--frame-governor=on";
  wchar_t* governorOffArgs[] = {exe, governorOff};
  wchar_t* governorOnArgs[] = {exe, governorOn};
  EXPECT(parseArgs(1, governorOffArgs).frameGovernor && !parseArgs(1, governorOffArgs).frameGovernorGiven);
  EXPECT(!parseArgs(2, governorOffArgs).frameGovernor && parseArgs(2, governorOffArgs).frameGovernorGiven);
  EXPECT(parseArgs(2, governorOnArgs).frameGovernor && parseArgs(2, governorOnArgs).frameGovernorGiven);
}

// ---- frame-rate governor. Plants use measured numbers: a windowed app 59 Hz / 8 ms and a heavy app on the 4K
// display 27 Hz / 25-36 ms (site logs); the same 10 ms render gave 31 Hz / 30 ms at 60 fps and 59 Hz at 30 fps (bench).
struct GovernorRun {
  framegov::Governor governor;
  double now = 0, pageCapacity = 60;
  bool pageSeen = true, running = true, hold = false;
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
      if (governor.tick(now, &c, hold)) changes.push_back({now, c});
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
    EXPECT(r.changes.empty() && r.governor.fps() == 60);
  }
  // The green boundary and the reported 60 fps / 49 Hz interaction must survive busy inference and a short dip.
  for (double hz : {45.0, 49.0, 54.0}) {
    GovernorRun r;
    r.run(30, [hz](int, double t) { return t > 5000 && t < 5250 ? Plant{29, 30} : Plant{hz, 13.5}; });
    EXPECT(r.changes.empty() && r.governor.fps() == 60);
  }
  // The 4K trace unchanged by pacing must not leave the page parked at 20.
  {
    GovernorRun r;
    r.run(6, [](int, double t) { return Plant{27.0, 30.5 + 5.5 * std::sin(t / 300.0)}; });
    EXPECT(r.changes.size() == 2 && r.governor.fps() == 60);
    if (r.changes.size() == 2) {
      EXPECT(r.changes[0].second.toFps == 45 && r.changes[1].second.toFps == 60);
      EXPECT(r.changes[0].first >= 1900 && r.changes[0].first <= 2300);
      EXPECT(r.changes[0].second.text.find("tracking 27 Hz") != std::string::npos);
    }
  }
  // A 45 fps probe cannot free time on a 32 fps page. Stale or already slower pages are not candidates.
  {
    const auto slow = [](int, double) { return Plant{29, 30}; };
    GovernorRun r;
    r.pageCapacity = 32;
    r.run(5, slow);
    EXPECT(r.changes.size() == 2 && r.changes.front().second.toFps == 30 && r.governor.fps() == 60);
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
    EXPECT(limited.changes.empty());
  }
  // A useful intermediate limit is recovered quickly when raising it causes a real loss, then retried less often.
  {
    GovernorRun r;
    r.run(25, [](int cap, double) { return cap == 60 ? Plant{31, 30} : Plant{59, 13.5}; });
    EXPECT(r.governor.fps() == 45 && r.changes.size() == 5);
    if (r.changes.size() == 5) {
      EXPECT(r.changes[1].second.toFps == 60 && r.changes[2].second.toFps == 45);
      EXPECT(r.changes[2].first - r.changes[1].first < 1600);
      EXPECT(r.changes[3].first - r.changes[2].first > r.changes[1].first - r.changes[0].first);
    }
  }
  // Recovery may give up surplus Hz, but must not reduce the page again for a green 49 Hz.
  {
    GovernorRun r;
    r.run(4, [](int cap, double) { return cap == 60 ? Plant{31, 30} : Plant{59, 13.5}; });
    r.run(20, [](int, double) { return Plant{49, 13.5}; });
    EXPECT(r.changes.size() == 2 && r.governor.fps() == 60);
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
    r.run(10, overloaded);
    EXPECT(r.changes.size() == 3 && r.governor.fps() == 20 && r.governor.describe().find("20 fps") == 0);
    r.run(20, [healthy](int, double) { return healthy; });
    EXPECT(r.changes.size() == 6 && r.governor.fps() == 60);
    if (r.changes.size() == 6) {
      EXPECT(r.changes[3].second.toFps == 30 && r.changes[4].second.toFps == 45 && r.changes[5].second.toFps == 60);
    }
  }
  // The owner found 20 fps too low to look at: by default the same load stops at 30 fps, a 45 fps floor only moves
  // between 60 and 45, and a floor between rungs is a rung of its own.
  {
    GovernorRun r;
    r.run(10, overloaded);
    EXPECT(r.changes.size() == 2 && r.governor.fps() == 30);
    GovernorRun floor45;
    floor45.governor.setTuning({45, 45});
    floor45.run(30, overloaded);
    EXPECT(!floor45.changes.empty() && floor45.governor.fps() == 45);
    for (const auto& change : floor45.changes) EXPECT(change.second.toFps == 60 || change.second.toFps == 45);
    GovernorRun floor40;
    floor40.governor.setTuning({40, 45});
    floor40.run(10, overloaded);
    EXPECT(floor40.changes.size() == 2 && floor40.governor.fps() == 40);
  }
  // The tracking target is how hard it works for tracking: at 30 Hz a busy 31 Hz tracker is ready enough; at 60 Hz a
  // busy 50 Hz tracker is not, and the 45 fps rung that lifts it to 62 Hz is kept.
  {
    GovernorRun relaxed;
    relaxed.governor.setTuning({30, 30});
    relaxed.run(30, [](int, double) { return Plant{31, 30}; });
    EXPECT(relaxed.changes.empty());
    GovernorRun eager;
    eager.governor.setTuning({30, 60});
    eager.run(4, [](int cap, double) { return cap == 60 ? Plant{50, 13.5} : Plant{62, 10}; });
    EXPECT(!eager.changes.empty() && eager.changes[0].second.toFps == 45 && eager.governor.fps() == 45);
  }
  // The rate step is how gently it cuts: with a 5 fps step a tracker gaining 5 Hz per cut walks 60, 55, 50 to the 45 fps
  // floor, where the default 15 fps step goes straight from 60 to 45.
  {
    const auto smooth = [](int cap, double) { return Plant{87.0 - cap, 20}; };
    GovernorRun gentle;
    gentle.governor.setTuning({45, 45, 5});
    gentle.run(12, smooth);
    EXPECT(gentle.changes.size() == 3 && gentle.governor.fps() == 45);
    if (gentle.changes.size() == 3) {
      EXPECT(gentle.changes[0].second.toFps == 55 && gentle.changes[1].second.toFps == 50 && gentle.changes[2].second.toFps == 45);
    }
    GovernorRun coarse;
    coarse.governor.setTuning({45, 45});
    coarse.run(12, smooth);
    EXPECT(coarse.changes.size() == 1 && coarse.changes[0].second.toFps == 45);
  }
  // A new floor, target or step applies at once from the full rate with fresh timing; the same values again change
  // nothing, and values outside the steppers' range are held to it.
  {
    GovernorRun r;
    r.governor.setTuning({20, 45});
    r.run(10, overloaded);
    EXPECT(r.governor.fps() == 20);
    r.governor.setTuning({20, 45});
    EXPECT(r.governor.fps() == 20);
    r.governor.setTuning({45, 45});
    EXPECT(r.governor.fps() == 60 && r.governor.describe() == "60 fps, no tracker");
    r.governor.setTuning({5, 99, 1});
    EXPECT(r.governor.tuning() == (framegov::Tuning{20, 60, 5}));
    r.governor.setTuning({5, 99, 40});
    EXPECT(r.governor.tuning() == (framegov::Tuning{20, 60, 15}));
  }
  // Live comparison must restore the full limit and forget pressure without needing a new provider start event.
  {
    GovernorRun r;
    r.governor.setTuning({20, 45});
    r.run(10, overloaded);
    EXPECT(r.governor.fps() == 20);
    r.governor.setEnabled(false);
    EXPECT(!r.governor.enabled() && r.governor.fps() == 60);
    r.run(5, overloaded);
    EXPECT(r.governor.fps() == 60);
    r.governor.setEnabled(true);
    EXPECT(r.governor.enabled() && r.governor.describe() == "60 fps, no tracker");
    for (int i = 0; i < 80; ++i) {
      r.now += 1000.0 / 27;
      r.governor.page(r.now, 60);
      r.governor.inference(0, r.now, 30);
      r.governor.publication(0, r.now, r.now - 30, 27);
      r.governor.tick(r.now, nullptr);
      if (i == 40) EXPECT(r.governor.fps() == 60);
    }
    EXPECT(r.governor.fps() == 45);
  }
  // A 30 fps camera is slow without being GPU-bound (8 ms inference, 24% busy): never a step.
  {
    GovernorRun r;
    r.run(30, [](int, double) { return Plant{30.0, 8.0}; });
    EXPECT(r.changes.empty());
  }
  // A tracker that stalls (no results) is not a slow tracker; one that is gone releases the page after 3 s.
  {
    GovernorRun r;
    r.run(4, overloaded);
    EXPECT(r.governor.fps() < 60);
    const size_t n = r.changes.size();
    r.run(2, [](int, double) { return Plant{0.0, 0.0}; });
    EXPECT(r.changes.size() == n);
    r.run(2, [](int, double) { return Plant{0.0, 0.0}; });
    EXPECT(r.governor.fps() == 60 && !r.changes.empty() && r.changes.back().second.text.find("tracker idle") != std::string::npos);
  }
  // A live 8 Hz tracker with 120 ms inferences is slow, not stalled: it steps down. A 1 Hz trickle and a stall do not.
  {
    GovernorRun r;
    r.run(3, [](int, double) { return Plant{8.0, 120.0}; });
    EXPECT(r.governor.fps() < 60 && !r.changes.empty() && r.changes[0].second.text.find("tracking 8 Hz") != std::string::npos);
    GovernorRun trickle;
    trickle.run(20, [](int, double) { return Plant{1.0, 120.0}; });
    EXPECT(trickle.changes.empty());
  }
  // Two inputs: a busy 27 Hz tracker is not hidden by a healthy 30 Hz one, and two healthy inputs change nothing.
  {
    GovernorRun r;
    r.runSources(3, 2, [](uint32_t id, int, double) { return id == 0 ? Plant{27.0, 30.0} : Plant{30.0, 8.0}; });
    EXPECT(r.governor.fps() < 60 && !r.changes.empty() && r.changes[0].second.text.find(", input 0") != std::string::npos);
    GovernorRun healthy;
    healthy.runSources(20, 2, [](uint32_t id, int, double) { return id == 0 ? Plant{59.0, 8.0} : Plant{30.0, 8.0}; });
    EXPECT(healthy.changes.empty());
  }
  // Headroom must be continuous: a 2.5 s dropout (shorter than the 3 s idle release) in the middle of a hold restarts it.
  {
    GovernorRun r;
    r.run(4, [](int cap, double) { return cap == 60 ? Plant{27, 30} : Plant{59, 8}; });
    EXPECT(r.governor.fps() < 60);
    const size_t n = r.changes.size();
    r.run(1, [](int, double) { return Plant{59.0, 8.0}; });
    r.run(2.5, [](int, double) { return Plant{0.0, 0.0}; });
    r.run(1.2, [](int, double) { return Plant{59.0, 8.0}; });
    EXPECT(r.changes.size() == n);  // The hold cannot span a dropout.
    r.run(4, [](int, double) { return Plant{59.0, 8.0}; });
    EXPECT(r.changes.size() == n + 1);
  }
  // No tracker at all: nothing to govern.
  {
    GovernorRun r;
    r.run(10, [](int, double) { return Plant{0.0, 0.0}; });
    EXPECT(r.changes.empty() && r.governor.describe() == "60 fps, no tracker");
  }
}

static void testFrameGovernorSwitch() {
  HostArgs args;
  nlohmann::json none = nlohmann::json::object();
  EXPECT(hostcfg::frameGovernorEnabled(none, args));
  EXPECT(!hostcfg::frameGovernorEnabled(nlohmann::json{{"frameGovernor", false}}, args));
  EXPECT(hostcfg::frameGovernorEnabled(nlohmann::json{{"frameGovernor", true}}, args));
  EXPECT(!hostcfg::frameGovernorEnabled(nlohmann::json{{"plugins", {{"desktop", {{"frameGovernor", false}}}}}}, args));
  EXPECT(hostcfg::frameGovernorEnabled(nlohmann::json{{"plugins", {{"desktop", {{"fullscreen", true}}}}}}, args));
  EXPECT(hostcfg::frameGovernorEnabled(nlohmann::json{{"frameGovernor", "off"}}, args));
  // The command line wins over the saved setting in both directions.
  HostArgs off = args, on = args;
  off.frameGovernor = false, off.frameGovernorGiven = true;
  on.frameGovernor = true, on.frameGovernorGiven = true;
  EXPECT(hostcfg::frameGovernorEnabled(nlohmann::json{{"frameGovernor", true}}, off) == false);
  EXPECT(hostcfg::frameGovernorEnabled(nlohmann::json{{"frameGovernor", false}}, on) == true);

  // The Run settings' floor, target and step reach the governor from the desktop block, a package's from the top level.
  using framegov::Tuning;
  EXPECT(hostcfg::frameGovernorTuning(none) == (Tuning{30, 45, 15}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json{{"frameGovernorMinFps", 45}, {"frameGovernorTargetHz", 35}}) == (Tuning{45, 35}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json::parse(
      R"({"frameGovernorStepFps":10,"plugins":{"desktop":{"frameGovernorStepFps":5}}})")) == (Tuning{30, 45, 5}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json{{"frameGovernorStepFps", 1e30}}) == (Tuning{30, 45, 15}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json::parse(
      R"({"frameGovernorMinFps":25,"plugins":{"desktop":{"frameGovernorMinFps":50,"frameGovernorTargetHz":55}}})")) == (Tuning{50, 55}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json{{"frameGovernorMinFps", "45"}, {"frameGovernorTargetHz", 44.6}}) == (Tuning{30, 45}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json{{"frameGovernorMinFps", 1e30}, {"frameGovernorTargetHz", -5}}) == (Tuning{60, 20}));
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
  std::vector<double> frames, passEnds;
  double followingFrom = -1, followingUntil = -1, wakeMs = 1;
  double stallEvery = 0, stallMs = 0;  // the loop does not look for stallMs at the start of every stallEvery
  std::vector<double> followingStarts;
  void run(double from, double to) {
    double nextPass = period(false) > 0 ? from + 5 : 1e18;
    bool wasFollowing = pacer.following();
    for (double now = from; now < to; now += 1) {
      if (now >= nextPass) {
        pacer.passEnded(now, passMs);
        passEnds.push_back(now);
        nextPass = now + period(pacer.following());
      }
      const bool stalled = stallEvery > 0 && std::fmod(now, stallEvery) < stallMs;
      if (!stalled && std::fmod(now, wakeMs) == 0 && pacer.due(now, tracked, limits)) frames.push_back(now);
      if (pacer.following() && followingFrom < 0) followingFrom = now;
      if (pacer.following() != wasFollowing) {
        wasFollowing = pacer.following();
        if (wasFollowing) followingStarts.push_back(now);
      }
      if (!pacer.following() && followingFrom >= 0 && followingUntil < 0) followingUntil = now;
    }
  }
  int framesIn(double from, double to) const {
    return int(std::count_if(frames.begin(), frames.end(), [&](double t) { return t >= from && t < to; }));
  }
};

static void testFramePacer() {
  {  // Tracking starved at 33 Hz beside the page: after a second of it, frames start at each pass end, and tracking rises.
    PacerRun r;
    r.period = [](bool following) { return following ? 19.2 : 30.0; };
    r.run(0, 6000);
    EXPECT(r.followingFrom >= 1000 && r.followingFrom < 2500);
    EXPECT(r.followingUntil < 0);
    EXPECT(r.framesIn(0, 1000) >= 59 && r.framesIn(0, 1000) <= 61);  // the clock before it
    EXPECT(r.framesIn(4000, 5000) >= 50 && r.framesIn(4000, 5000) <= 53);  // one per pass, the page follows tracking
    int atPassEnd = 0, total = 0;
    for (double f : r.frames) {
      if (f < 4000) continue;
      ++total;
      atPassEnd += std::any_of(r.passEnds.begin(), r.passEnds.end(), [&](double t) { return std::abs(t - f) < 1.01; });
    }
    EXPECT(total >= 90 && atPassEnd == total);
  }
  {  // The same starved tracker, but following does not help: back to the clock after the trial, and it waits before retrying.
    PacerRun r;
    r.period = [](bool) { return 30.0; };
    r.run(0, 20000);
    EXPECT(r.followingFrom >= 1000);
    EXPECT(r.followingUntil >= r.followingFrom + 3000 && r.followingUntil < r.followingFrom + 3500);
    EXPECT(r.framesIn(r.followingUntil + 100, r.followingUntil + 1100) >= 59);
    // The first retry waits the 6 s backoff, though the tracker is starved again at once.
    EXPECT(r.followingStarts.size() >= 2 && r.followingStarts[1] >= r.followingUntil + 6000);
  }
  {  // Tracking already green (60 Hz, passes of 6 ms): the timer's rate is kept, no frame waits for a pass.
    PacerRun r;
    r.passMs = 6;
    r.period = [](bool) { return 1000.0 / 60; };
    r.run(0, 5000);
    EXPECT(r.followingFrom < 0);
    EXPECT(r.framesIn(1000, 2000) >= 59 && r.framesIn(1000, 2000) <= 61);
  }
  {  // A heavy scene that still fits (60 Hz, passes of 12 ms, busy most of the time): tracking is green, so no following.
    PacerRun r;
    r.passMs = 12;
    r.period = [](bool) { return 1000.0 / 60; };
    r.run(0, 5000);
    EXPECT(r.followingFrom < 0 && r.framesIn(2000, 3000) >= 59 && r.framesIn(2000, 3000) <= 61);
  }
  {  // A slow tracker that is not busy (a 33 Hz camera): the GPU is not the cause, frames stay on the clock.
    PacerRun r;
    r.passMs = 5;
    r.period = [](bool) { return 30.0; };
    r.run(0, 5000);
    EXPECT(r.followingFrom < 0);
    EXPECT(r.framesIn(1000, 2000) >= 59 && r.framesIn(1000, 2000) <= 61);
  }
  {  // No tracker: frames on the clock at 60 Hz, and at the render limit when it is lower.
    PacerRun r;
    r.run(0, 3000);
    EXPECT(r.followingFrom < 0 && r.framesIn(1000, 2000) >= 59 && r.framesIn(1000, 2000) <= 61);
    PacerRun capped;
    capped.limits = {30, 20, 45};
    capped.run(0, 3000);
    EXPECT(capped.framesIn(1000, 2000) >= 29 && capped.framesIn(1000, 2000) <= 31);
  }
  {  // The loop looks only every 8 ms, as when it sleeps through a coarse timer: the rate stays near the limit.
    PacerRun r;
    r.wakeMs = 8;
    r.run(0, 3000);
    EXPECT(r.framesIn(1000, 2000) >= 59 && r.framesIn(1000, 2000) <= 63);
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
    EXPECT(r.followingFrom < 0 && r.framesIn(1000, 2000) >= 59 && r.framesIn(1000, 2000) <= 61);
    double closest = 1e9;
    for (size_t k = 1; k < r.frames.size(); ++k) closest = (std::min)(closest, r.frames[k] - r.frames[k - 1]);
    EXPECT(closest >= 1000.0 / framepace::browserFrameRate(r.limits.maxFps));
  }
  {  // The switch is off: a starved tracker's passes are ignored and frames stay on the clock.
    PacerRun r;
    r.tracked = false;
    r.period = [](bool) { return 30.0; };
    r.run(0, 5000);
    EXPECT(r.followingFrom < 0 && r.framesIn(3000, 4000) >= 59 && r.framesIn(3000, 4000) <= 61);
  }
  {  // The render limit holds while following: passes at 200 Hz start no more frames than the limit.
    PacerRun r;
    r.limits = {30, 20, 45};
    r.period = [](bool following) { return following ? 5.0 : 30.0; };
    r.run(0, 4000);
    EXPECT(r.followingFrom >= 0 && r.framesIn(3000, 4000) >= 29 && r.framesIn(3000, 4000) <= 31);
  }
  {  // The render target holds while following: when passes slow down, no gap between frames exceeds 1/target seconds.
    PacerRun r;
    r.period = [](bool following) { return following ? 100.0 : 30.0; };
    r.run(0, 4500);
    EXPECT(r.followingFrom >= 0);
    double widest = 0;
    for (size_t k = 1; k < r.frames.size(); ++k)
      if (r.frames[k - 1] > r.followingFrom + 500 && r.frames[k] < r.followingFrom + 2500) widest = (std::max)(widest, r.frames[k] - r.frames[k - 1]);
    EXPECT(widest > 0 && widest <= 1000.0 / 30 + 1);
  }
  {  // The tracker stops while frames follow it: a quarter second later they follow the clock again.
    PacerRun r;
    r.period = [](bool following) { return following ? 19.2 : 30.0; };
    r.run(0, 2600);
    EXPECT(r.pacer.following());
    r.period = [](bool) { return 0.0; };
    r.run(2600, 3000);
    EXPECT(!r.pacer.following());  // the trial is not over yet, so this is the idle fallback
    r.run(3000, 5000);
    EXPECT(r.framesIn(4000, 5000) >= 59 && r.framesIn(4000, 5000) <= 61);
  }
  {  // Tracking at the camera's full rate for five seconds while following: the clock is tried again.
    PacerRun r;
    r.period = [](bool following) { return following ? 1000.0 / 60 : 30.0; };
    r.run(0, 20000);
    EXPECT(r.followingUntil > 0 && r.followingUntil < 10000);
  }
  {  // The log line's rates: 50 passes of 19 ms in one second, and the frames that the clock started meanwhile.
    PacerRun r;
    r.period = [](bool) { return 20.0; };
    r.run(0, 1000);
    framepace::Report report;
    EXPECT(!r.pacer.report(0, 1000, &report));  // the first call only opens the window
    EXPECT(r.pacer.report(1000, 500, &report));
    EXPECT(report.passes == 50 && std::abs(report.passMs - 19) < 0.01 && report.frames >= 59);
  }
}

// Two trackers, source: the pacer judges each input as the governor does. A 30 Hz tracker that is busy is starved
// beside a healthy 60 Hz one, and two starved 30 Hz trackers are not one 60 Hz tracker.
static void testFramePacerInputs() {
  const auto drive = [](framepace::Pacer& pacer, double periodA, double msA, double periodB, double msB, double to,
                        std::vector<double>* frames, std::vector<double>* endsA, std::vector<double>* endsB) {
    double nextA = 5, nextB = 7;
    for (double now = 0; now < to; now += 1) {
      if (now >= nextA) { pacer.passEnded(now, msA, 0); endsA->push_back(now); nextA = now + periodA; }
      if (now >= nextB) { pacer.passEnded(now, msB, 1); endsB->push_back(now); nextB = now + periodB; }
      if (pacer.due(now, true, {60, 30, 45})) frames->push_back(now);
    }
  };
  const auto nearEnd = [](const std::vector<double>& ends, double t) {
    return std::any_of(ends.begin(), ends.end(), [&](double e) { return std::abs(e - t) < 1.01; });
  };
  {  // Busy 30 Hz input beside a healthy 60 Hz one: it is the busy input's passes that start frames.
    framepace::Pacer pacer;
    std::vector<double> frames, endsA, endsB;
    drive(pacer, 30.0, 19, 1000.0 / 60, 4, 5000, &frames, &endsA, &endsB);
    EXPECT(pacer.following());
    int total = 0, atBusy = 0;
    for (double f : frames) {
      if (f < 3000) continue;
      ++total;
      atBusy += nearEnd(endsA, f);
    }
    EXPECT(total >= 50 && atBusy == total);
  }
  {  // Two busy 30 Hz inputs: together 60 Hz, but each is starved on its own, so frames follow.
    framepace::Pacer pacer;
    std::vector<double> frames, endsA, endsB;
    drive(pacer, 30.0, 19, 30.0, 19, 3000, &frames, &endsA, &endsB);
    EXPECT(pacer.following());
  }
  {  // The input being followed stops while the other keeps running: back to the clock.
    framepace::Pacer pacer;
    double nextA = 5, nextB = 7;
    for (double now = 0; now < 6000; now += 1) {
      if (now >= nextA && now < 3000) { pacer.passEnded(now, 19, 0); nextA = now + 30; }
      if (now >= nextB) { pacer.passEnded(now, 4, 1); nextB = now + 1000.0 / 60; }
      pacer.due(now, true, {60, 30, 45});
      if (now == 2900) EXPECT(pacer.following());
    }
    EXPECT(!pacer.following());
  }
}

// The governor holds new cuts while the pacer tries to follow a tracker, since following may make tracking green with
// the page at full rate. Source: the Sync render with tracking change's requirement that the governor holds meanwhile.
static void testGovernorHold() {
  const auto overloaded = [](int cap, double) { return cap == 60 ? std::pair<double, double>{27, 30} : std::pair<double, double>{36, 25}; };
  GovernorRun held;
  held.hold = true;
  held.run(10, overloaded);
  EXPECT(held.changes.empty() && held.governor.fps() == 60);
  held.hold = false;
  held.run(10, overloaded);
  EXPECT(!held.changes.empty() && held.governor.fps() < 60);
}

static void testFaviconPixels() {
  const unsigned char bgra[] = {
      0x00, 0x00, 0xff, 0xff, 0x00, 0xff, 0x00, 0xff,
      0xff, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff, 0xff,
  };
  HICON icon = loadIconPixels(bgra, 2, 2, 16);
  EXPECT(icon != nullptr);
  if (icon) DestroyIcon(icon);
}

static void testResolveAppPath() {
  const std::wstring root = L"C:\\app";
  std::wstring f;
  EXPECT(resolveAppPath(root, "/", &f) && f == L"C:\\app\\index.html");
  EXPECT(resolveAppPath(root, "/assets/main.js?v=3#x", &f) && f == L"C:\\app\\assets\\main.js");
  EXPECT(resolveAppPath(root, "/a/./b//c.png", &f) && f == L"C:\\app\\a\\b\\c.png");
  EXPECT(resolveAppPath(root, "/models/my%20model.glb", &f) && f == L"C:\\app\\models\\my model.glb");
  EXPECT(resolveAppPath(root, "/sub/", &f) && f == L"C:\\app\\sub\\index.html");
  // Anything that could leave the app folder is refused.
  EXPECT(!resolveAppPath(root, "/../secret.txt", &f));
  EXPECT(!resolveAppPath(root, "/a/../../secret.txt", &f));
  EXPECT(!resolveAppPath(root, "/%2e%2e/secret.txt", &f));
  EXPECT(!resolveAppPath(root, "/C:/Windows/win.ini", &f));
  // An encoded backslash is either refused or stays a literal name inside the root.
  EXPECT(!resolveAppPath(root, "/a%5c..%5c..%5csecret", &f) ||
         (f.rfind(L"C:\\app\\", 0) == 0 && f.find(L"\\..") == std::wstring::npos));
}

static void testWebSocket() {
  // RFC 6455 section 1.3 example.
  EXPECT(channel::acceptKey("dGhlIHNhbXBsZSBub25jZQ==") == "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
  uint8_t small[3] = {1, 2, 3};
  auto f = channel::encodeBinaryFrame(small, 3);
  EXPECT(f.size() == 5 && f[0] == 0x82 && f[1] == 3 && f[4] == 3);
  std::vector<uint8_t> mid(300, 7);
  f = channel::encodeBinaryFrame(mid.data(), mid.size());
  EXPECT(f.size() == 304 && f[1] == 126 && f[2] == 1 && f[3] == 44);
  std::vector<uint8_t> big(70000, 9);
  f = channel::encodeBinaryFrame(big.data(), big.size());
  EXPECT(f.size() == 70010 && f[1] == 127 && f[7] == 1 && f[8] == 0x11 && f[9] == 0x70);
}

// Channel v2 payloads as protocol.ts decodes them (packages/sdk/test/channel.test.ts mirrors these bytes).
static void testChannelV2() {
  EXPECT(channel::kVersion == 2);
  EXPECT(channel::kProjection == 6 && channel::kSetProjection == 103);
  XrbHand hand{};
  hand.id = 7;
  XrbHandFrame f{};
  f.size = sizeof(f);
  f.capabilities = XRB_CAP_PINCH | XRB_CAP_PALM;
  f.capture_time_ms = 1234.5;
  f.tracking_hz = 60;
  f.count = 1;
  f.hands = &hand;
  std::vector<uint8_t> h = channel::encodeHands(f);
  EXPECT(h.size() == 16 + 456 && h[12] == 1 && h[13] == (XRB_CAP_PINCH | XRB_CAP_PALM) && h[16] == 7);

  std::vector<uint8_t> st = channel::encodeStatus(XRB_INPUT_DEVICE_MISSING, 0, "no camera");
  EXPECT(st.size() == 19 && st[0] == 3 && st[8] == 9 && memcmp(&st[10], "no camera", 9) == 0);

  const uint8_t rgb[8] = {1, 2, 3, 4, 5, 6, 0xEE, 0xEE};  // one row of 2 RGB pixels, stride 8: the pad is dropped
  XrbBox box{10, 20, 30, 40, 0.9f};
  XrbImage img{};
  img.size = sizeof(img);
  img.stream = 3;
  img.label = "Camera 2 colour";
  img.format = XRB_IMAGE_RGB8;
  img.width = 2, img.height = 1, img.full_width = 4, img.full_height = 2;
  img.stride = 8;
  img.pixels = rgb;
  img.box_count = 1;
  img.boxes = &box;
  std::vector<uint8_t> p;
  channel::MessageType type{};
  EXPECT(channel::encodeImage(img, &p, &type));
  EXPECT(type == channel::kDebugImage + 3);
  EXPECT(p.size() == 12 + 15 + 20 + 6);
  EXPECT(p[0] == 3 && p[1] == XRB_IMAGE_RGB8 && p[2] == 1 && p[3] == 15);
  uint16_t dims[4];
  memcpy(dims, &p[4], 8);
  EXPECT(dims[0] == 2 && dims[1] == 1 && dims[2] == 4 && dims[3] == 2);
  EXPECT(memcmp(&p[12], "Camera 2 colour", 15) == 0);
  float bx[5];
  memcpy(bx, &p[27], 20);
  EXPECT(bx[0] == 10 && bx[3] == 40 && approx(bx[4], 0.9f));
  EXPECT(p[47] == 1 && p[52] == 6);
  img.stream = channel::kDebugStreams;  // no message type left
  EXPECT(!channel::encodeImage(img, &p, &type));
  img.stream = 0, img.format = 99;
  EXPECT(!channel::encodeImage(img, &p, &type));
}

// Page heartbeat in both forms (old: fps only), and the status line for tools.
static void testStatusReport() {
  auto frame = [](size_t payload) {
    std::vector<uint8_t> m(sizeof(channel::Header) + payload, 0);
    m[0] = channel::kPageFrame;
    m[1] = channel::kVersion;
    return m;
  };
  const size_t p = sizeof(channel::Header);
  std::vector<uint8_t> oldMsg = frame(12);
  float fps = 59.5f;
  memcpy(&oldMsg[p + 8], &fps, 4);
  PageReport r;
  EXPECT(decodePageFrame(oldMsg.data(), oldMsg.size(), &r));
  EXPECT(std::fabs(r.fps - 59.5) < 1e-6 && std::isnan(r.frameMs) && std::isnan(r.latencyMs) && r.eyeW == 0);

  std::vector<uint8_t> newMsg = frame(24);
  const float vals[] = {60.0f, 16.6f, 21.0f};
  memcpy(&newMsg[p + 8], vals, sizeof(vals));
  const uint16_t eye[] = {1920, 1080};
  memcpy(&newMsg[p + 20], eye, sizeof(eye));
  EXPECT(decodePageFrame(newMsg.data(), newMsg.size(), &r));
  EXPECT(std::fabs(r.frameMs - 16.6) < 1e-4 && std::fabs(r.latencyMs - 21.0) < 1e-6 && r.eyeW == 1920 && r.eyeH == 1080);

  std::vector<uint8_t> shortMsg = frame(8);
  EXPECT(!decodePageFrame(shortMsg.data(), shortMsg.size(), &r));
  newMsg[0] = channel::kEyes;
  EXPECT(!decodePageFrame(newMsg.data(), newMsg.size(), &r));

  // The page's 2D/3D request: one byte after the header.
  std::vector<uint8_t> setView = frame(1);
  setView[0] = channel::kSetView;
  bool want = true;
  EXPECT(decodeSetView(setView.data(), setView.size(), &want) && !want);
  setView[p] = 1;
  EXPECT(decodeSetView(setView.data(), setView.size(), &want) && want);
  EXPECT(!decodeSetView(setView.data(), p, &want));
  EXPECT(!decodeSetView(newMsg.data(), newMsg.size(), &want));
  setView[0] = channel::kSetCameras;
  EXPECT(decodeSetCameras(setView.data(), setView.size(), &want) && want);
  setView[p] = 0;
  EXPECT(decodeSetCameras(setView.data(), setView.size(), &want) && !want);
  EXPECT(!decodeSetCameras(setView.data(), p, &want));
  EXPECT(!decodeSetView(setView.data(), setView.size(), &want));
  setView[0] = channel::kSetProjection;
  setView[p] = 1;
  EXPECT(decodeSetProjection(setView.data(), setView.size(), &want) && want);
  setView[p] = 0;
  EXPECT(decodeSetProjection(setView.data(), setView.size(), &want) && !want);
  setView[p] = 2;
  EXPECT(!decodeSetProjection(setView.data(), setView.size(), &want));
  EXPECT(!decodeSetProjection(setView.data(), p, &want));
  // Legacy Pause stays byte-identical for ordinary runs; a run whose observer hook owns Pause never gets kPause=1.
  EXPECT(legacyPauseValue(true, false) == 1 && legacyPauseValue(false, false) == 0);
  EXPECT(legacyPauseValue(true, true) == -1 && legacyPauseValue(false, true) == -1);
  std::vector<uint8_t> applied = frame(2); applied[0] = channel::kSetAppliedPause; applied[p] = '{'; applied[p + 1] = '}';
  std::string json;
  EXPECT(decodeAppliedPause(applied.data(), applied.size(), channel::kSetAppliedPause, &json) && json == "{}");
  EXPECT(!decodeAppliedPause(applied.data(), applied.size(), channel::kAppliedPauseStatus, &json));
  EXPECT(!decodeAppliedPause(applied.data(), p, channel::kSetAppliedPause, &json));
  EXPECT(!decodeAppliedPause(setView.data(), setView.size(), channel::kSetProjection, &json));
  applied.resize(p + 4097); EXPECT(!decodeAppliedPause(applied.data(), applied.size(), channel::kSetAppliedPause, &json));

  HostStatus s;
  s.uptimeS = 3.25;
  s.handState = "off";
  s.clients = 1;
  EXPECT(statusJson(s) == "{\"uptimeS\":3.2,\"session\":false,\"stereo\":false,\"pageFps\":null,\"frameMs\":null,\"latencyMs\":null,\"eyeW\":null,\"eyeH\":null,"
                          "\"pageAgeMs\":null,\"handsHz\":0.0,\"handState\":\"off\",\"hands\":0,\"clients\":1}");
  s.pageSeen = true;
  s.page = r;  // the new-form report above
  s.page.latencyMs = std::nan("");
  s.pageAgeMs = 120;
  s.handsHz = 55.4;
  s.handState = "run\"ning";
  s.handCount = 2;
  s.session = true;
  s.stereo = true;
  EXPECT(statusJson(s) == "{\"uptimeS\":3.2,\"session\":true,\"stereo\":true,\"pageFps\":60.0,\"frameMs\":16.60,\"latencyMs\":null,\"eyeW\":1920,\"eyeH\":1080,"
                          "\"pageAgeMs\":120,\"handsHz\":55.4,\"handState\":\"run\\\"ning\",\"hands\":2,\"clients\":1}");
  // The panel's live switch and steppers confirm a change from these keys.
  s.frameGovernor = true, s.pageFpsCap = 45, s.frameGovernorMinFps = 30, s.frameGovernorTargetHz = 45, s.frameGovernorStepFps = 5;
  EXPECT(statusJson(s).ends_with(",\"clients\":1,\"frameGovernor\":true,\"pageFpsCap\":45,\"frameGovernorMinFps\":30,\"frameGovernorTargetHz\":45,\"frameGovernorStepFps\":5}"));
}

// The plugin ABI header means the same layouts to a C plugin and to the C++ host.
static void testPluginAbi() {
  const size_t cpp[] = {sizeof(XrbHand),     sizeof(XrbHandFrame), sizeof(XrbImage),     sizeof(XrbDisplayInfo), sizeof(XrbEyes),
                        sizeof(XrbHost),     sizeof(XrbInputApi),  sizeof(XrbDisplayApi), sizeof(XrbPlatformApi), sizeof(XrbPluginInfo)};
  for (int i = 0; i < (int)(sizeof(cpp) / sizeof(cpp[0])); i++) EXPECT(xrb_abi_check_c(i) == cpp[i]);
  EXPECT(XRB_INPUT_DEVICE_MISSING == 3 && XRB_INPUT_FAILED == 4);  // the channel's STATUS state numbers
  // ABI 1.2 display capability: read only when the plugin's struct covers it.
  XrbDisplayInfo d{};
  d.size = sizeof(d);
  EXPECT(!providers::pointerSpansPanel(d));
  d.pointer_spans_panel = 1;
  EXPECT(providers::pointerSpansPanel(d));
  d.size = (uint32_t)offsetof(XrbDisplayInfo, pointer_spans_panel);  // a 1.1 plugin's struct
  EXPECT(!providers::pointerSpansPanel(d));
}

static std::wstring testExeDir() {
  wchar_t p[MAX_PATH];
  GetModuleFileNameW(nullptr, p, MAX_PATH);
  std::wstring s(p);
  return s.substr(0, s.find_last_of(L"\\/"));
}

// Discovery against the test plugins (C, /MD) built next to host-tests.
static void testPluginCatalog() {
  plugins::Catalog c;
  c.scan({testExeDir() + L"\\test-plugins", L"C:\\does\\not\\exist"});
  const plugins::Plugin* in = c.find(XRB_ROLE_INPUT, "tinput");
  EXPECT(in != nullptr);
  EXPECT(in && std::string(in->info.version) == "0.0.1" && in->dir.find(L"test-plugins\\input") != std::wstring::npos);
  EXPECT(c.find(XRB_ROLE_DISPLAY, "tdisplay") != nullptr);
  EXPECT(c.find(XRB_ROLE_PLATFORM, "tplatform") != nullptr);
  EXPECT(c.find(XRB_ROLE_DISPLAY, "tinput") == nullptr);  // name and role must both match
  // Wrong ABI major: queried, then rejected with both versions.
  EXPECT(c.find(XRB_ROLE_INPUT, "oldabi") == nullptr);
  bool oldRejected = false;
  for (const plugins::Rejected& r : c.rejected())
    if (r.path.find(L"oldabi") != std::wstring::npos && r.reason.find("plugin ABI 99.") != std::string::npos) oldRejected = true;
  EXPECT(oldRejected);
  // Unknown name: the available ones can be listed.
  EXPECT(c.find(XRB_ROLE_INPUT, "missing") == nullptr);
  EXPECT(c.names(XRB_ROLE_INPUT).find("tinput") != std::string::npos);
  EXPECT(c.find(XRB_ROLE_INPUT, "legacy") != nullptr);
  plugins::Catalog empty;
  EXPECT(empty.names(XRB_ROLE_INPUT) == "none found");
  const std::string json = plugins::catalogJson(c, {{XRB_ROLE_INPUT, "none", "no hands"}});
  EXPECT(json.rfind("{\"abi\":\"1.3\",\"plugins\":[{\"role\":\"input\",\"name\":\"none\"", 0) == 0);
  EXPECT(json.find("\"name\":\"tdisplay\"") != std::string::npos && json.find("\"builtin\":false") != std::string::npos);
  EXPECT(json.find("\"rejected\":[{\"path\":") != std::string::npos);
  std::string err;
  EXPECT(in && c.load(*in, &err) != nullptr);
}

// Roles and plugin configuration: command line over config file over defaults.
static void testHostConfig() {
  using nlohmann::json;
  EXPECT(hostcfg::inferValue("8000") == json(8000));
  EXPECT(hostcfg::inferValue("0.5") == json(0.5));
  EXPECT(hostcfg::inferValue("true") == json(true));
  EXPECT(hostcfg::inferValue("[1,2]") == json::array({1, 2}));
  EXPECT(hostcfg::inferValue("\"8000\"") == json("8000"));
  EXPECT(hostcfg::inferValue("C:\\cams") == json("C:\\cams"));
  EXPECT(hostcfg::inferValue("") == json(""));

  HostArgs urlArgs;
  const json online = {{"url", "https://example.test/apps/sample/"}};
  EXPECT(hostcfg::selectUrl(online, urlArgs) == "https://example.test/apps/sample/");
  EXPECT(hostcfg::selectUrl(json::object(), urlArgs).empty());
  EXPECT(hostcfg::selectUrl(json{{"url", 12}}, urlArgs).empty());
  urlArgs.appDir = L"local-app";
  EXPECT(hostcfg::selectUrl(online, urlArgs).empty());
  urlArgs.url = "https://override.test/";
  EXPECT(hostcfg::selectUrl(online, urlArgs) == urlArgs.url);

  HostArgs a;
  json file = json::parse(R"({"input":"tracker","display":"stereo","plugins":{"tracker":{"exposureUs":5000,"laserPower":100},"stereo":{"mode":"3d"}}})");
  hostcfg::Selection s = hostcfg::selectRoles(file, a);
  EXPECT(s.input == "tracker" && s.inputs == std::vector<std::string>{"tracker"} && s.mouse && s.keyboard);
  EXPECT(s.display == "stereo" && s.platform.empty());
  const json multi = json::parse(R"({"inputs":["mouse","tracker","simulated","tracker"],"input":"tracker"})");
  s = hostcfg::selectRoles(multi, a);
  EXPECT(s.mouse && !s.keyboard && s.inputs == (std::vector<std::string>{"tracker", "simulated"}));
  a.input = "replay";
  a.platform = "none";
  s = hostcfg::selectRoles(file, a);
  EXPECT(s.input == "replay" && s.inputs == std::vector<std::string>{"replay"} && s.platform.empty());
  s = hostcfg::selectRoles(json::object(), HostArgs{});
  EXPECT(s.input == "none" && s.display == "desktop" && s.platform.empty());  // the defaults
  EXPECT(s.view == "3d" && s.cameraProjection == "perspective");
  // A package records how its Run preset starts the app; an explicit command line still wins.
  const json started = json::parse(R"({"display":"stereo","displayFallback":"desktop","view":"2d","cameraProjection":"orthographic"})");
  s = hostcfg::selectRoles(started, HostArgs{});
  EXPECT(s.view == "2d" && s.cameraProjection == "orthographic" && s.displayFallback == "desktop");
  HostArgs explicitView;
  explicitView.view = "3d"; explicitView.viewGiven = true;
  explicitView.cameraProjection = "perspective"; explicitView.projectionGiven = true;
  s = hostcfg::selectRoles(started, explicitView);
  EXPECT(s.view == "3d" && s.cameraProjection == "perspective");
  s = hostcfg::selectRoles(json::parse(R"({"view":"sideways","cameraProjection":"fisheye"})"), HostArgs{});
  EXPECT(s.view == "3d" && s.cameraProjection == "perspective");
  // A package records the app's cursor style for the page; anything but a style name is ignored.
  EXPECT(hostcfg::selectRoles(json::parse(R"({"cursor":"ring-dot"})"), HostArgs{}).cursor == "ring-dot");
  // Auto and the scene arrow (ABI 1.2) pass through: the page resolves auto, and the host accepts arrow.
  for (const char* style : {"auto", "arrow"}) EXPECT(hostcfg::selectRoles(json{{"cursor", style}}, HostArgs{}).cursor == style);
  EXPECT(hostcfg::selectRoles(json::object(), HostArgs{}).cursor.empty());
  EXPECT(hostcfg::selectRoles(json::parse(R"({"cursor":"Ring<script>"})"), HostArgs{}).cursor.empty());
  // The cursor scale passes through from 1 to 5; missing, out of range or not a number is not set (0).
  EXPECT(hostcfg::selectRoles(json::parse(R"({"cursorScale":1.5})"), HostArgs{}).cursorScale == 1.5);
  for (const char* text : {R"({"cursorScale":1})", R"({"cursorScale":5})"}) EXPECT(hostcfg::selectRoles(json::parse(text), HostArgs{}).cursorScale > 0);
  for (const char* text : {R"({})", R"({"cursorScale":0.5})", R"({"cursorScale":5.5})", R"({"cursorScale":"2"})", R"({"cursorScale":null})"})
    EXPECT(hostcfg::selectRoles(json::parse(text), HostArgs{}).cursorScale == 0);
  // The app version passes through as given (a package's build version, a run's manifest version); anything that is
  // not 1 to 32 letters, digits, dots, dashes and pluses starting with a letter or digit is not set.
  for (const char* version : {"0.1.5", "2.0.0-beta.1", "1.0+build.7", "X"}) EXPECT(hostcfg::selectRoles(json{{"appVersion", version}}, HostArgs{}).appVersion == version);
  for (const char* text : {R"({})", R"({"appVersion":""})", R"({"appVersion":0.15})", R"({"appVersion":"1.0 <b>"})", R"({"appVersion":".1"})", R"({"appVersion":"123456789012345678901234567890123"})"})
    EXPECT(hostcfg::selectRoles(json::parse(text), HostArgs{}).appVersion.empty());

  a.pluginOptions = {{"tracker", "exposureUs", "8000"}, {"tracker", "area.size", "[0.4,0.3,0.3]"}, {"stereo", "mode", "2d"}};
  const json hp = hostcfg::pluginConfig(file, "tracker", a);
  EXPECT(hp["exposureUs"] == 8000 && hp["laserPower"] == 100);  // command line over file, rest kept
  EXPECT(hp["area"]["size"] == json::array({0.4, 0.3, 0.3}));
  EXPECT(hostcfg::pluginConfig(file, "stereo", a)["mode"] == "2d");
  EXPECT(hostcfg::pluginConfig(file, "missing", a) == json::object());
}

// Creating and starting providers, and what happens when one fails.
static void testProviderFailures() {
  plugins::Catalog c;
  c.scan({testExeDir() + L"\\test-plugins"});
  std::vector<std::string> logs;
  int lastState = -1;
  std::string lastStatus, lastLifecycle;
  int frames = 0, firstId = -1;
  providers::Sink sink;
  sink.log = [&](const std::string& src, int, const std::string& t) { logs.push_back(src + ": " + t); };
  sink.inputStatus = [&](int s, float, const std::string& t) { lastState = s, lastStatus = t; };
  sink.hands = [&](const XrbHandFrame& f) { frames++, firstId = f.count ? f.hands[0].id : -1; };
  sink.lifecycle = [&](int e, const std::string& j) { lastLifecycle = std::to_string(e) + j; };
  std::string err;
  // Unknown name: built-ins and plugins of that role are listed.
  providers::Input in;
  EXPECT(!providers::createInput("missing", c, "{}", &sink, &in, &err));
  EXPECT(err.find("no input provider named \"missing\"") != std::string::npos && err.find("none") != std::string::npos &&
         err.find("tinput") != std::string::npos);
  // A DLL compiled against the frozen earlier header loads, creates and runs unchanged.
  EXPECT(providers::createInput("legacy", c, "{}", &sink, &in, &err));
  EXPECT(providers::startInput(in, sink) && lastStatus == "legacy running");
  in.reset();
  // A plugin input that runs: one status, one frame with hand 7.
  EXPECT(providers::createInput("tinput", c, "{}", &sink, &in, &err) && !in.builtin);
  EXPECT(providers::startInput(in, sink) && lastState == XRB_INPUT_RUNNING && frames == 1 && firstId == 7);
  in.reset();
  // An input that fails to start: the app keeps going, the page is told why.
  EXPECT(providers::createInput("tinput", c, R"({"failStart":true})", &sink, &in, &err));
  EXPECT(!providers::startInput(in, sink));
  EXPECT(lastState == XRB_INPUT_FAILED && lastStatus.find("test failure on request") != std::string::npos);
  in.reset();
  EXPECT(!providers::createInput("tinput", c, R"({"failCreate":true})", &sink, &in, &err) && !in);
  // A display that fails: an error without fallback, the fallback with one.
  auto cfg = [](const std::string& n) { return n == "tdisplay" ? std::string(R"({"failStart":true})") : std::string("{}"); };
  providers::Display d;
  XrbDisplayInfo info{};
  EXPECT(!providers::openDisplay("tdisplay", "", c, cfg, &sink, &d, &info, &err));
  EXPECT(err.find("display tdisplay failed to open: test failure on request") != std::string::npos && !d);
  EXPECT(providers::openDisplay("tdisplay", "desktop", c, cfg, &sink, &d, &info, &err));
  EXPECT(d.name == "desktop" && d.builtin && info.layout == XRB_LAYOUT_MONO && !info.can_switch);
  d.reset();
  EXPECT(providers::openDisplay("tdisplay", "", c, [](const std::string&) { return std::string("{}"); }, &sink, &d, &info, &err));
  EXPECT(info.eye_width == 640 && info.layout == XRB_LAYOUT_SBS && info.can_switch == 1);
  XrbEyes eyes{sizeof(eyes)};
  d.api->poll_eyes(d.self, &eyes);
  EXPECT(approx(eyes.right[0], 0.03f) && !eyes.stale);
  EXPECT(d.api->begin_exit(d.self) == 3);
  // A platform: its configure reaches the host.
  providers::Platform p;
  EXPECT(providers::createPlatform("tplatform", c, "{}", &sink, &p, &err) && p.api->start(p.self) == 0);  EXPECT(lastLifecycle == std::to_string(XRB_LIFECYCLE_CONFIGURE) + "{\"k\":\"v\"}");
}

// --record-hands= of any provider replays as the same stream: record `simulated` the way the host
// does (channel messages into a .hands file), replay the file, compare what each delivered.
static void testRecordReplay() {
  struct Seen {
    std::vector<std::vector<uint8_t>> hands;  // XrbHand bytes per frame
    std::vector<double> captureMs;
    std::vector<std::string> status;
  };
  auto watch = [](Seen* seen, channel::Server* chan, HandRecorder* rec) {
    providers::Sink s;
    s.hands = [=](const XrbHandFrame& f) {
      seen->hands.emplace_back((const uint8_t*)f.hands, (const uint8_t*)f.hands + f.count * sizeof(XrbHand));
      seen->captureMs.push_back(f.capture_time_ms);
      if (chan && rec) {
        const std::vector<uint8_t> p = channel::encodeHands(f), m = chan->publish(channel::kHands, p.data(), p.size());
        rec->write(m.data(), m.size());
      }
    };
    s.inputStatus = [=](int st, float hz, const std::string& t) {
      seen->status.push_back(std::to_string(st) + " " + t);
      if (chan && rec) {
        const std::vector<uint8_t> p = channel::encodeStatus(st, hz, t), m = chan->publish(channel::kStatus, p.data(), p.size());
        rec->write(m.data(), m.size());
      }
    };
    return s;
  };
  plugins::Catalog none;
  std::string err;
  wchar_t tmp[MAX_PATH];
  GetTempPathW(MAX_PATH, tmp);
  const std::wstring file = std::wstring(tmp) + L"app-host-tests.hands";

  Seen live;
  channel::Server chan;
  HandRecorder rec;
  EXPECT(rec.open(file));
  providers::Sink liveSink = watch(&live, &chan, &rec);
  providers::Input sim;
  EXPECT(providers::createInput("simulated", none, R"({"hands":2,"rateHz":100})", &liveSink, &sim, &err) && sim.builtin);
  EXPECT(providers::startInput(sim, liveSink));
  Sleep(300);
  sim.api->stop(sim.self);
  rec.close();
  EXPECT(live.hands.size() >= 20 && live.status.size() == 1);
  EXPECT(!live.hands.empty() && live.hands[0].size() == 2 * sizeof(XrbHand));

  Seen replayed;
  providers::Sink replaySink = watch(&replayed, nullptr, nullptr);
  providers::Input rp;
  const nlohmann::json cfg = {{"file", narrow(file)}};
  EXPECT(providers::createInput("replay", none, cfg.dump(), &replaySink, &rp, &err) && providers::startInput(rp, replaySink));
  for (int i = 0; i < 200 && replayed.hands.size() < live.hands.size(); i++) Sleep(10);
  rp.api->stop(rp.self);
  EXPECT(replayed.status == live.status);
  EXPECT(replayed.hands == live.hands);  // byte for byte
  bool timing = replayed.captureMs.size() == live.captureMs.size();
  for (size_t i = 1; timing && i < live.captureMs.size(); i++)
    timing = std::fabs((replayed.captureMs[i] - replayed.captureMs[0]) - (live.captureMs[i] - live.captureMs[0])) < 1e-6;
  EXPECT(timing);  // same capture times, shifted as a whole

  // No file, or a missing one: the input fails with the reason.
  providers::Input bad;
  EXPECT(providers::createInput("replay", none, "{}", &replaySink, &bad, &err) && !providers::startInput(bad, replaySink));
  EXPECT(replayed.status.back().find("no recording given") != std::string::npos);
  DeleteFileW(file.c_str());
}

#include "shell_policy.h"
#include "debug_shortcut.h"

static void testShellPolicy() {
  using nlohmann::json;
  EXPECT(DebugShortcut::fromConfig(json::object()).key == 0);
  for (const auto& invalid : {"Escape", "KeyD", "Shift+KeyD", "Ctrl+Escape", "Ctrl+Ctrl+KeyD", "F25"})
    EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", invalid}}}}).key == 0);
  auto shortcut = DebugShortcut::fromConfig({{"debug", {{"shortcut", "Ctrl+KeyD"}}}});
  bool toggled = false;
  EXPECT(!shortcut.consume('D', true, false, false, false, false, &toggled));
  EXPECT(!shortcut.consume('D', true, true, true, false, false, &toggled));
  EXPECT(!shortcut.consume('D', true, true, false, false, false, &toggled, false, true));
  EXPECT(shortcut.consume('D', true, true, false, false, false, &toggled) && toggled && shortcut.visible);
  EXPECT(shortcut.consume('D', true, true, false, false, true, &toggled) && !toggled);
  EXPECT(shortcut.consume('D', false, false, false, false, false, &toggled) && !toggled);
  EXPECT(shortcut.consume('D', true, true, false, false, false, &toggled) && toggled && !shortcut.visible);
  EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", "F12"}}}}).key == 0x7b);
  EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", "Ctrl+Space"}}}}).key == 0x20);
  EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", "Alt+ArrowUp"}}}}).key == 0x26);
  EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", "Ctrl+Backquote"}}}}).key == 0xc0);
  EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", "Ctrl+Numpad1"}}}}).key == 0x61);
  auto enter = DebugShortcut::fromConfig({{"debug", {{"shortcut", "Ctrl+NumpadEnter"}}}});
  EXPECT(!enter.consume(0x0d, true, true, false, false, false, &toggled));
  EXPECT(enter.consume(0x0d, true, true, false, false, false, &toggled, true) && toggled);
  PageShell shell;
  EXPECT(!shell.mayClose(true, "page-a", "page-a", "first"));
  EXPECT(!shell.registerPage("page-a", "page-b", "first"));
  EXPECT(shell.registerPage("page-a", "page-a", "first"));
  EXPECT(shell.mayClose(true, "page-a", "page-a", "first"));
  EXPECT(!shell.mayClose(false, "page-a", "page-a", "first"));
  EXPECT(!shell.accepts("page-a", "page-a", "foreign"));
  EXPECT(!shell.accepts("page-b", "page-a", "first"));
  shell.reset();
  EXPECT(!shell.accepts("page-a", "page-a", "first"));
  EXPECT(shell.registerPage("page-a", "page-a", "reload"));
  EXPECT(!shell.accepts("page-a", "page-a", "first"));
  EXPECT(shell.accepts("page-a", "page-a", "reload"));
}

static void testHandProfiles() {
  using nlohmann::json;
  const json p = {{"version", 1}, {"offsetMm", {{"x", 0}, {"y", 0}, {"z", 0}}}, {"sizeFactor", 1}, {"appearance", json::object()}};
  json e = {{"version", 1}, {"runId", "fixture-run-123456789"}, {"revision", std::string(64, 'a')}, {"sequence", 0}, {"profile", p}};
  EXPECT(handprofile::validProfile(p)); EXPECT(handprofile::validEnvelope(e));
  auto glossy = p; glossy["appearance"]["shininess"] = .4; EXPECT(handprofile::validProfile(glossy));
  glossy["appearance"]["shininess"] = 1.5; EXPECT(!handprofile::validProfile(glossy));
  auto skin = p; skin["appearance"]["meshColorLinear"] = {.8, .47, .3}; skin["appearance"]["meshBrightness"] = 2; EXPECT(handprofile::validProfile(skin));
  skin["appearance"]["meshBrightness"] = 2.5; EXPECT(!handprofile::validProfile(skin));
  skin["appearance"]["meshBrightness"] = 1; skin["appearance"]["meshColorLinear"] = {.8, .47}; EXPECT(!handprofile::validProfile(skin));
  handprofile::State state{e};
  auto newer = e; newer["sequence"] = 2; newer["profile"]["sizeFactor"] = .8;
  EXPECT(state.accept(newer)); EXPECT(!state.accept(e)); EXPECT(state.accept(newer));
  auto wrong = newer; wrong["runId"] = "foreign-run-123456789"; EXPECT(!state.accept(wrong));
  wrong = newer; wrong["profile"]["offsetMm"]["x"] = 151; EXPECT(!state.accept(wrong));
  wrong = newer; wrong["sequence"] = 2.5; EXPECT(!state.accept(wrong));
  wrong = newer; wrong["profile"]["appearance"]["jointColorLinear"] = json::array({0, 2, 1}); EXPECT(!state.accept(wrong));
  EXPECT(state.acknowledge(newer)); EXPECT(!state.acknowledge(e));
  std::string text = newer.dump(); std::vector<uint8_t> bytes(16 + text.size()); bytes[0] = handprofile::kSetProfile; bytes[1] = 2;
  memcpy(bytes.data() + 16, text.data(), text.size()); EXPECT(handprofile::decode(bytes.data(), bytes.size(), handprofile::kSetProfile) == newer);
  bytes[1] = 1; EXPECT(handprofile::decode(bytes.data(), bytes.size(), handprofile::kSetProfile).is_null());
  EXPECT(handprofile::decode(bytes.data(), 2, handprofile::kSetProfile).is_null());
}

// ---- Debug topics (debug_topics.h): validation, retention, watch lists, core topics.

static std::string declareJson(const std::string& topic, const std::string& kind = "metrics") {
  return "{\"op\":\"declare\",\"topic\":\"" + topic + "\",\"title\":\"T\",\"group\":\"G\",\"kind\":\"" + kind +
         "\",\"fields\":[{\"key\":\"fps\",\"label\":\"fps\",\"unit\":\"fps\",\"good\":57,\"warn\":30,\"max\":120}]}";
}
static std::string dataJson(const std::string& topic, const std::string& values = "{\"fps\":54}") {
  return "{\"op\":\"data\",\"topic\":\"" + topic + "\",\"t\":123456.7,\"values\":" + values + "}";
}

// Encoding, size caps, namespace and kind rejection (task 1.1).
static void testDebugValidation() {
  using channel::DebugResult;
  EXPECT(channel::kDebug == 9 && channel::kDebugControl == 106);
  EXPECT(channel::validDebugTopic("core.frame") && channel::validDebugTopic("app.my-game.score_2"));
  EXPECT(channel::validDebugTopic("plugin.x.y") && !channel::validDebugTopic("core.") && !channel::validDebugTopic("core.Frame"));
  EXPECT(!channel::validDebugTopic("core.a..b") && !channel::validDebugTopic("core.-a") && !channel::validDebugTopic("app.a."));
  EXPECT(channel::validDebugTopic("app." + std::string(60, 'a')) && !channel::validDebugTopic("app." + std::string(61, 'a')));

  channel::DebugTopics d;
  DebugResult r = d.accept(declareJson("core.frame"));
  EXPECT(r.kind == DebugResult::kDeclared && r.topic == "core.frame");
  EXPECT(d.accept(declareJson("app.thing", "record")).kind == DebugResult::kDeclared);
  EXPECT(d.accept(declareJson("app.pics", "images")).kind == DebugResult::kDeclared);
  r = d.accept(declareJson("app.chart", "chart"));
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "bad-kind" && r.logRejection);
  r = d.accept(declareJson("app.chart", "chart"));
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "bad-kind" && !r.logRejection);  // logged once per topic and reason
  r = d.accept(declareJson("plugin.x.y"));
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "namespace" && r.logRejection);
  EXPECT(d.accept(declareJson("other.thing")).reason == "namespace");
  EXPECT(d.accept(declareJson("core.Bad")).reason == "bad-topic");
  EXPECT(d.accept("{not json").reason == "malformed");
  EXPECT(d.accept("[1,2]").reason == "malformed");
  EXPECT(d.accept("{\"op\":\"paint\",\"topic\":\"core.frame\"}").reason == "bad-op");
  EXPECT(d.accept("{\"op\":\"declare\",\"topic\":\"core.x\",\"kind\":\"record\",\"group\":\"G\",\"fields\":[]}").reason == "bad-declaration");
  EXPECT(d.accept("{\"op\":\"declare\",\"topic\":\"core.x\",\"title\":\"T\",\"group\":\"G\",\"kind\":\"record\",\"fields\":[{\"key\":\"1x\"}]}").reason ==
         "bad-declaration");
  EXPECT(d.accept("{\"op\":\"declare\",\"topic\":\"core.x\",\"title\":\"T\",\"group\":\"G\",\"kind\":\"record\",\"fields\":[{\"key\":\"x\",\"good\":\"a\"}]}").reason ==
         "bad-declaration");
  EXPECT(d.accept("{\"op\":\"declare\",\"topic\":\"core.x\",\"title\":\"" + std::string(81, 't') + "\",\"group\":\"G\",\"kind\":\"record\",\"fields\":[]}").reason ==
         "bad-declaration");
  // Size cap: 16384 bytes of JSON; one byte more is rejected, the topic still named for the log.
  const std::string base = dataJson("core.frame", "{\"s\":\"\"}");
  std::string atCap = dataJson("core.frame", "{\"s\":\"\",\"pad\":\"" + std::string(channel::kDebugMaxPayload - base.size() - 9, 'x') + "\"}");
  EXPECT(atCap.size() == channel::kDebugMaxPayload);
  EXPECT(d.accept(atCap).reason == "bad-data");  // within the cap, but a string value over 200 characters
  r = d.accept(atCap + " ");
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "too-large" && r.topic == "core.frame");
  // Data: values are finite numbers, strings up to 200 characters or null; only for declared topics.
  EXPECT(d.accept(dataJson("core.frame", "{\"fps\":54,\"s\":\"" + std::string(200, 'a') + "\",\"n\":null}")).kind == DebugResult::kData);
  EXPECT(d.accept(dataJson("core.frame", "{\"fps\":[1]}")).reason == "bad-data");
  EXPECT(d.accept(dataJson("core.frame", "{\"fps\":1e999}")).kind == DebugResult::kRejected);
  EXPECT(d.accept("{\"op\":\"data\",\"topic\":\"core.frame\",\"values\":{}}").reason == "bad-data");  // no t
  r = d.accept(dataJson("app.nobody"));
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "undeclared" && r.logRejection);
  EXPECT(!d.accept(dataJson("app.nobody")).logRejection);
  // Watch: only from clients; invalid names ignored, sorted, no duplicates, at most 64.
  r = d.accept("{\"op\":\"watch\",\"topics\":[\"core.session\",\"plugin.x\",\"core.frame\",\"core.session\",7]}");
  EXPECT(r.kind == DebugResult::kWatch && r.topics == std::vector<std::string>({"core.frame", "core.session"}));
  EXPECT(d.accept("{\"op\":\"watch\",\"topics\":[\"core.frame\"]}", false).reason == "bad-op");
  std::string many = "{\"op\":\"watch\",\"topics\":[";
  for (int i = 0; i < 70; i++) many += (i ? ",\"app.t" : "\"app.t") + std::to_string(i) + "\"";
  EXPECT(d.accept(many + "]}").topics.size() == channel::kDebugMaxWatch);
  // Topic cap includes all reserved core names; a 65th is rejected, re-declaring remains valid.
  for (const char* topic : channel::kDebugReservedCoreTopics)
    EXPECT(d.accept(declareJson(topic), false).kind == DebugResult::kDeclared);
  while (d.topicCount() < channel::kDebugMaxTopics) d.accept(declareJson("app.fill" + std::to_string(d.topicCount())));
  r = d.accept(declareJson("app.one-too-many"));
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "too-many-topics");
  EXPECT(d.accept(declareJson("core.frame", "record")).kind == DebugResult::kDeclared);
  EXPECT(d.topicCount() == channel::kDebugMaxTopics);
}

// Newest declaration and data per topic, replay, data only to watchers, the watched union (1.2, 1.3).
static void testDebugRetentionAndWatch() {
  channel::DebugTopics d;
  EXPECT(d.watchedJson() == "{\"op\":\"watched\",\"topics\":[]}");
  d.accept(declareJson("core.frame"));
  d.accept(declareJson("app.b", "record"));
  d.accept(declareJson("core.frame", "record"));  // the newer declaration replaces the older one
  auto decl = d.declarations();
  EXPECT(decl.size() == 2 && decl[0].first == "app.b" && decl[1].first == "core.frame" && decl[1].second == declareJson("core.frame", "record"));
  EXPECT(d.latestData("core.frame") == nullptr);
  d.accept(dataJson("core.frame", "{\"fps\":1}"));
  d.accept(dataJson("core.frame", "{\"fps\":2}"));
  EXPECT(d.latestData("core.frame") && *d.latestData("core.frame") == dataJson("core.frame", "{\"fps\":2}"));

  std::vector<std::string> added;
  EXPECT(!d.watched("core.frame"));
  EXPECT(d.setWatch(1, {"core.frame"}, &added));  // union changed
  EXPECT(added == std::vector<std::string>({"core.frame"}));
  EXPECT(d.watched("core.frame") && d.clientWatches(1, "core.frame") && !d.clientWatches(2, "core.frame"));
  EXPECT(!d.setWatch(2, {"core.frame", "bad name"}, &added));  // same union
  EXPECT(added == std::vector<std::string>({"core.frame"}) && d.clientWatches(2, "core.frame"));
  EXPECT(!d.setWatch(1, {"core.frame"}, &added) && added.empty());  // nothing new for client 1
  EXPECT(d.setWatch(2, {"core.frame", "app.b"}, &added) && added == std::vector<std::string>({"app.b"}));
  EXPECT(d.watchedJson() == "{\"op\":\"watched\",\"topics\":[\"app.b\",\"core.frame\"]}");
  EXPECT(!d.removeClient(1));  // client 2 still watches both
  EXPECT(d.removeClient(2));
  EXPECT(d.watchedTopics().empty() && !d.watched("core.frame"));
  EXPECT(!d.removeClient(3));  // never watched anything
}

// core.session from the @status values (2.2) and core.cameras on and off from watch state (2.3).
static void testDebugCoreTopics() {
  channel::DebugTopics d;
  EXPECT(d.accept(debugtopics::sessionDeclaration(), false).kind == channel::DebugResult::kDeclared);
  EXPECT(d.accept(debugtopics::camerasDeclaration(), false).kind == channel::DebugResult::kDeclared);
  const nlohmann::json decl = nlohmann::json::parse(debugtopics::sessionDeclaration(), nullptr, false);
  EXPECT(jsonOr(decl, "kind", "") == "record" && jsonOr(decl, "topic", "") == "core.session");
  std::vector<std::string> keys;
  for (const auto& f : decl["fields"]) keys.push_back(jsonOr(f, "key", "") + "/" + jsonOr(f, "unit", ""));
  EXPECT(keys == std::vector<std::string>({"uptime/s", "clients/", "handState/", "handsHz/", "hands/", "eyeSize/", "latencyMs/ms", "pageFpsCap/fps", "frameGovernor/"}));
  EXPECT(jsonOr(decl["fields"][3], "label", "") == "Tracking, fps");
  const nlohmann::json cams = nlohmann::json::parse(debugtopics::camerasDeclaration(), nullptr, false);
  EXPECT(jsonOr(cams, "kind", "") == "images" && cams["fields"].is_array() && cams["fields"].empty());

  HostStatus s;
  s.uptimeS = 3.26;
  s.handState = "off";
  s.clients = 2;
  std::string text = debugtopics::sessionData(s, 1000.04);
  EXPECT(d.accept(text, false).kind == channel::DebugResult::kData);
  nlohmann::json j = nlohmann::json::parse(text, nullptr, false);
  nlohmann::json v = j["values"];
  EXPECT(jsonOr(j, "topic", "") == "core.session" && std::fabs(jsonOr(j, "t", 0.0) - 1000.0) < 1e-9);
  EXPECT(std::fabs(jsonOr(v, "uptime", 0.0) - 3.3) < 1e-9 && jsonOr(v, "clients", 0) == 2 && jsonOr(v, "handState", "") == "off");
  EXPECT(jsonOr(v, "hands", -1) == 0 && jsonOr(v, "handsHz", -1.0) == 0.0 && v["eyeSize"].is_null() && v["latencyMs"].is_null());
  s.pageSeen = true;
  s.page.eyeW = 1920, s.page.eyeH = 1080, s.page.latencyMs = 21.04;
  s.handState = "running", s.handsHz = 59.96, s.handCount = 2;
  v = nlohmann::json::parse(debugtopics::sessionData(s, 1), nullptr, false)["values"];
  EXPECT(jsonOr(v, "eyeSize", "") == "1920x1080" && std::fabs(jsonOr(v, "latencyMs", 0.0) - 21.0) < 1e-9);
  EXPECT(std::fabs(jsonOr(v, "handsHz", 0.0) - 60.0) < 1e-9 && jsonOr(v, "hands", 0) == 2 && jsonOr(v, "handState", "") == "running");
  s.page.latencyMs = std::nan("");
  v = nlohmann::json::parse(debugtopics::sessionData(s, 1), nullptr, false)["values"];
  EXPECT(v["latencyMs"].is_null() && v["pageFpsCap"].is_null() && v["frameGovernor"].is_null());
  s.pageFpsCap = 45, s.governor = "45 fps, 60 -> 45 fps (tracking slow: tracking 31 Hz, inference 30.0 ms)";
  v = nlohmann::json::parse(debugtopics::sessionData(s, 1), nullptr, false)["values"];
  EXPECT(jsonOr(v, "pageFpsCap", 0) == 45 && jsonOr(v, "frameGovernor", "") == s.governor);
  EXPECT(d.accept(debugtopics::sessionData(s, 1), false).kind == channel::DebugResult::kData);

  using debugtopics::cameraStreamWanted;
  EXPECT(!cameraStreamWanted(false, true, true));  // never without --camera-view=on
  EXPECT(!cameraStreamWanted(true, false, false));
  EXPECT(cameraStreamWanted(true, true, false) && cameraStreamWanted(true, false, true));
  // Watching core.cameras turns the streams on, the last watcher leaving turns them off; no restart.
  EXPECT(cameraStreamWanted(true, false, d.watched("core.cameras")) == false);
  d.setWatch(1, {"core.cameras"});
  EXPECT(cameraStreamWanted(true, false, d.watched("core.cameras")));
  d.removeClient(1);
  EXPECT(!cameraStreamWanted(true, false, d.watched("core.cameras")));
  EXPECT(cameraStreamWanted(true, true, d.watched("core.cameras")));  // kSetCameras still on
}

// A tiny WebSocket client for the loopback test (client frames masked, server frames not).
struct TestWsClient {
  SOCKET s = INVALID_SOCKET;
  bool connect(const std::string& url) {
    const size_t colon = url.rfind(':'), slash = url.find('/', colon);
    const int port = std::atoi(url.substr(colon + 1, slash - colon - 1).c_str());
    s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    sockaddr_in a{};
    a.sin_family = AF_INET;
    a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    a.sin_port = htons((u_short)port);
    if (::connect(s, (sockaddr*)&a, sizeof(a)) != 0) return false;
    const std::string req = "GET " + url.substr(slash) + " HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                            "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n";
    ::send(s, req.data(), (int)req.size(), 0);
    std::string resp;
    char c;
    DWORD timeout = 2000;
    setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeout, sizeof(timeout));
    while (resp.find("\r\n\r\n") == std::string::npos && recv(s, &c, 1, 0) == 1) resp += c;
    return resp.rfind("HTTP/1.1 101", 0) == 0;
  }
  void sendDebug(const std::string& json) {
    std::vector<uint8_t> msg(16 + json.size(), 0);
    msg[0] = channel::kDebugControl;
    msg[1] = channel::kVersion;
    memcpy(msg.data() + 16, json.data(), json.size());
    std::vector<uint8_t> f{0x82};
    if (msg.size() < 126) f.push_back(0x80 | (uint8_t)msg.size());
    else f.push_back(0x80 | 126), f.push_back((uint8_t)(msg.size() >> 8)), f.push_back((uint8_t)msg.size());
    const uint8_t mask[4] = {1, 2, 3, 4};
    f.insert(f.end(), mask, mask + 4);
    for (size_t i = 0; i < msg.size(); i++) f.push_back(msg[i] ^ mask[i & 3]);
    ::send(s, (const char*)f.data(), (int)f.size(), 0);
  }
  bool recvAll(uint8_t* b, size_t n) {
    while (n) {
      const int r = recv(s, (char*)b, (int)n, 0);
      if (r <= 0) return false;
      b += r, n -= r;
    }
    return true;
  }
  // Reads messages for up to `ms` and returns the kDebug JSON ones; stops early once `until` arrives.
  std::vector<std::string> read(int ms, const std::string& until = "") {
    std::vector<std::string> out;
    const ULONGLONG end = GetTickCount64() + ms;
    for (ULONGLONG now; (now = GetTickCount64()) < end;) {
      const DWORD timeout = (DWORD)(end - now);
      setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeout, sizeof(timeout));
      uint8_t h[2];
      if (!recvAll(h, 2)) break;
      uint64_t len = h[1] & 127;
      if (len == 126) {
        uint8_t e[2];
        if (!recvAll(e, 2)) break;
        len = e[0] << 8 | e[1];
      } else if (len == 127) {
        uint8_t e[8];
        if (!recvAll(e, 8)) break;
        len = 0;
        for (uint8_t x : e) len = len << 8 | x;
      }
      std::vector<uint8_t> p((size_t)len);
      if (len && !recvAll(p.data(), p.size())) break;
      if (p.size() < 16 || p[0] != channel::kDebug) continue;
      out.emplace_back(p.begin() + 16, p.end());
      if (!until.empty() && out.back() == until) break;
    }
    return out;
  }
  void close() {
    if (s != INVALID_SOCKET) closesocket(s);
    s = INVALID_SOCKET;
  }
};

static bool contains(const std::vector<std::string>& v, const std::string& s) { return std::find(v.begin(), v.end(), s) != v.end(); }

// The same through a real channel::Server on loopback with two clients.
static void testDebugChannelLoopback() {
  channel::Server srv;
  std::mutex m;
  std::vector<std::vector<std::string>> unions;
  srv.onDebugWatch = [&](const std::vector<std::string>& topics) {
    std::lock_guard<std::mutex> g(m);
    unions.push_back(topics);
  };
  auto lastUnionIs = [&](const std::vector<std::string>& expected) {  // waits up to a second
    for (int i = 0; i < 100; i++) {
      {
        std::lock_guard<std::mutex> g(m);
        if (!unions.empty() && unions.back() == expected) return true;
      }
      Sleep(10);
    }
    return false;
  };
  EXPECT(srv.start());
  const std::string declTest = declareJson("core.test", "record"), data1 = dataJson("core.test", "{\"fps\":1}"),
                    data2 = dataJson("core.test", "{\"fps\":2}");
  EXPECT(srv.publishDebug(declTest) && srv.publishDebug(data1));
  EXPECT(srv.publishDebug(declareJson("plugin.x.y")) && !srv.publishDebug(dataJson("core.nobody")));
  EXPECT(!srv.publishDebug("{\"op\":\"watch\",\"topics\":[\"core.test\"]}"));  // the host does not watch

  const std::string watchedNone = "{\"op\":\"watched\",\"topics\":[]}", watchedTest = "{\"op\":\"watched\",\"topics\":[\"core.test\"]}";
  TestWsClient a, b;
  EXPECT(a.connect(srv.url()));
  std::vector<std::string> got = a.read(1500, watchedNone);  // replay: declarations, then the watched state
  EXPECT(contains(got, declTest) && contains(got, watchedNone) && !contains(got, data1));

  a.sendDebug("{\"op\":\"watch\",\"topics\":[\"core.test\"]}");
  got = a.read(1500, watchedTest);
  EXPECT(contains(got, data1) && contains(got, watchedTest));  // the newest data at once, then the new union
  EXPECT(lastUnionIs({"core.test"}));
  EXPECT(srv.debugWatched("core.test") && !srv.debugWatched("core.other"));

  EXPECT(b.connect(srv.url()));
  got = b.read(1500, watchedTest);
  EXPECT(contains(got, declTest) && contains(got, watchedTest) && !contains(got, data1));
  EXPECT(srv.publishDebug(data2));
  got = a.read(1500, data2);
  EXPECT(contains(got, data2));
  // b publishes its own topics; a namespace outside app./core. and undeclared data go nowhere.
  const std::string declB = declareJson("app.b");
  b.sendDebug(declareJson("plugin.x.y"));
  b.sendDebug(dataJson("app.undeclared"));
  b.sendDebug(declB);
  got = a.read(1500, declB);
  EXPECT(contains(got, declB) && got.size() == 1);
  got = b.read(400);  // b sees its own declaration, never core.test data (it does not watch it)
  EXPECT(contains(got, declB) && !contains(got, data2));

  a.close();  // the only watcher leaves: the union is empty again
  got = b.read(1500, watchedNone);
  EXPECT(contains(got, watchedNone));
  for (int i = 0; i < 100 && srv.debugWatched("core.test"); i++) Sleep(10);
  EXPECT(!srv.debugWatched("core.test"));
  EXPECT(lastUnionIs({}));
  b.close();
  srv.stop();
}

// A counter source with scripted values; counts every read.
struct FakeCounters : machine::CounterSource {
  int reads = 0, closes = 0;
  uint64_t idle = 0, total = 0;
  machine::Read cpu = machine::Read::kOk, gpu = machine::Read::kNotReady, mem = machine::Read::kOk, vram = machine::Read::kOk;
  double gpuPercent = 0;
  machine::Read cpuTimes(uint64_t* i, uint64_t* t) override { reads++; *i = idle, *t = total; return cpu; }
  machine::Read memory(uint64_t* u, uint64_t* t) override { reads++; *u = 8ull << 30, *t = 32ull << 30; return mem; }
  machine::Read gpuLoad(double* p) override { reads++; *p = gpuPercent; return gpu; }
  machine::Read videoMemory(uint64_t* u, uint64_t* t) override { reads++; *u = 2ull << 30, *t = 12ull << 30; return vram; }
  void close() override { closes++; }
};

static void testMachineTopic() {
  channel::DebugTopics d;
  EXPECT(d.accept(machine::machineDeclaration(), false).kind == channel::DebugResult::kDeclared);
  const nlohmann::json decl = nlohmann::json::parse(machine::machineDeclaration(), nullptr, false);
  EXPECT(jsonOr(decl, "topic", "") == "core.machine" && jsonOr(decl, "kind", "") == "metrics");
  std::vector<std::string> keys;
  for (const auto& f : decl["fields"]) keys.push_back(jsonOr(f, "key", ""));
  EXPECT(keys == std::vector<std::string>({"cpu", "gpu", "memoryUsed", "memoryTotal", "videoMemoryUsed", "videoMemoryTotal"}));

  FakeCounters c;
  std::vector<std::string> logs;
  machine::MachineSampler s(&c, [&](const std::string& line) { logs.push_back(line); });
  // Not watched: no counter is read, nothing is published.
  EXPECT(s.tick(false, 0).empty() && s.tick(false, 1000).empty() && c.reads == 0 && c.closes == 0);
  // Watching starts: the first sample has memory but no CPU or GPU load yet (two samples needed).
  c.idle = 1000, c.total = 2000;
  std::string text = s.tick(true, 2000);
  EXPECT(d.accept(text, false).kind == channel::DebugResult::kData);
  nlohmann::json v = nlohmann::json::parse(text, nullptr, false)["values"];
  EXPECT(!v.contains("cpu") && !v.contains("gpu"));
  EXPECT(v["memoryUsed"].get<uint64_t>() == (8ull << 30) && v["memoryTotal"].get<uint64_t>() == (32ull << 30));
  EXPECT(v["videoMemoryUsed"].get<uint64_t>() == (2ull << 30) && v["videoMemoryTotal"].get<uint64_t>() == (12ull << 30));
  // One second later: 400 busy of 1000 -> 40 %, and the GPU rate is ready.
  c.idle = 1600, c.total = 3000, c.gpu = machine::Read::kOk, c.gpuPercent = 63.47;
  v = nlohmann::json::parse(s.tick(true, 3000), nullptr, false)["values"];
  EXPECT(std::fabs(jsonOr(v, "cpu", -1.0) - 40.0) < 1e-9 && std::fabs(jsonOr(v, "gpu", -1.0) - 63.5) < 1e-9);
  EXPECT(logs.empty());
  // Watching stops: the source is closed once, and nothing is read until watching starts again.
  const int reads = c.reads;
  EXPECT(s.tick(false, 4000).empty() && s.tick(false, 5000).empty() && c.closes == 1 && c.reads == reads && !s.active());
  // Watching again warms up again: no CPU value from the stale sample before.
  c.idle = 5000, c.total = 9000;
  v = nlohmann::json::parse(s.tick(true, 6000), nullptr, false)["values"];
  EXPECT(!v.contains("cpu") && v.contains("gpu"));

  // A failing GPU counter: omitted, logged once, the others keep updating.
  FakeCounters f;
  f.gpu = machine::Read::kFailed;
  logs.clear();
  machine::MachineSampler g(&f, [&](const std::string& line) { logs.push_back(line); });
  f.idle = 0, f.total = 100;
  g.tick(true, 0);
  for (int i = 1; i <= 3; i++) {
    f.idle += 50, f.total += 100;
    text = g.tick(true, i * 1000.0);
    EXPECT(d.accept(text, false).kind == channel::DebugResult::kData);
    v = nlohmann::json::parse(text, nullptr, false)["values"];
    EXPECT(!v.contains("gpu") && std::fabs(jsonOr(v, "cpu", -1.0) - 50.0) < 1e-9 && v.contains("memoryUsed") && v.contains("videoMemoryUsed"));
  }
  EXPECT(logs.size() == 1 && logs[0].find("GPU load") != std::string::npos);
  // Every counter failing: an empty values object, still valid data; each failure logged once.
  f.cpu = f.mem = f.vram = machine::Read::kFailed;
  for (int i = 0; i < 3; i++) {
    text = g.tick(true, 9000.0 + i);
    EXPECT(d.accept(text, false).kind == channel::DebugResult::kData);
    EXPECT(nlohmann::json::parse(text, nullptr, false)["values"].empty());
  }
  EXPECT(logs.size() == 4);

  // The thread: samples only while watched, publishes through the callback, stops cleanly.
  {
    auto source = std::make_unique<FakeCounters>();
    FakeCounters* raw = source.get();
    std::atomic<bool> watched{false};
    std::mutex m;
    std::vector<std::string> published;
    machine::MachineTopic topic;
    topic.start(std::move(source), [&] { return watched.load(); },
                [&](const std::string& data) { std::lock_guard<std::mutex> lock(m); published.push_back(data); },
                [] { return 1.0; }, nullptr);
    topic.wake();
    Sleep(100);
    {
      std::lock_guard<std::mutex> lock(m);
      EXPECT(published.empty() && raw->reads == 0);
    }
    watched = true;
    topic.wake();  // watching started: sampled at once, not a second later
    Sleep(200);
    {
      std::lock_guard<std::mutex> lock(m);
      EXPECT(published.size() == 1);
    }
    topic.stop();
  }
}

static void testGpuCounters() {
  const std::string luid = machine::luidKey(0, 0xD1A5);
  EXPECT(luid == "luid_0x00000000_0x0000D1A5");
  EXPECT(machine::luidKey(-1, 0x10) == "luid_0xFFFFFFFF_0x00000010");
  const std::vector<std::pair<std::string, double>> engines = {
      {"pid_100_luid_0x00000000_0x0000D1A5_phys_0_eng_0_engtype_3D", 30},
      {"pid_200_luid_0x00000000_0x0000D1A5_phys_0_eng_0_engtype_3D", 25},
      {"pid_100_luid_0x00000000_0x0000D1A5_phys_0_eng_3_engtype_VideoDecode", 70},
      {"pid_100_luid_0x00000000_0x0000AAAA_phys_0_eng_0_engtype_3D", 99},  // another adapter
      {"garbage", 50},
  };
  double p = -1;
  EXPECT(machine::gpuEngineLoad(engines, luid, &p) && std::fabs(p - 70) < 1e-9);  // the busiest engine
  EXPECT(machine::gpuEngineLoad({{"pid_1_luid_0x00000000_0x0000D1A5_phys_0_eng_0_engtype_3D", 80},
                                 {"pid_2_luid_0x00000000_0x0000D1A5_phys_0_eng_0_engtype_3D", 45}},
                                luid, &p) &&
         p == 100);
  EXPECT(machine::gpuEngineLoad(engines, "", &p) && std::fabs(p - 99) < 1e-9);
  EXPECT(!machine::gpuEngineLoad(engines, "luid_0x00000000_0x00000001", &p));
  double sum = 0;
  EXPECT(machine::adapterSum({{"luid_0x00000000_0x0000D1A5_phys_0", 1000}, {"luid_0x00000000_0x0000D1A5_phys_1", 24},
                              {"luid_0x00000000_0x0000AAAA_phys_0", 5000}},
                             luid, &sum) &&
         sum == 1024);
  EXPECT(!machine::adapterSum({}, luid, &sum));
}

static void testSystemRecord() {
  channel::DebugTopics d;
  EXPECT(d.accept(machine::systemDeclaration(), false).kind == channel::DebugResult::kDeclared);
  machine::SystemInfo s;
  s.screenW = 3840, s.screenH = 2160, s.refreshHz = 60, s.windowW = 3840, s.windowH = 2160;
  s.gpu = "Test GPU", s.cpu = "Test CPU", s.cores = 16, s.memoryBytes = 34359738368ull, s.os = "Windows 11 (build 26300)";
  s.display = "desktop", s.view = "3D", s.input = "none";
  const std::string text = machine::systemData(s, 12.34);
  EXPECT(d.accept(text, false).kind == channel::DebugResult::kData);
  nlohmann::json v = nlohmann::json::parse(text, nullptr, false)["values"];
  EXPECT(jsonOr(v, "screen", "") == "3840x2160 @ 60 Hz" && jsonOr(v, "window", "") == "3840x2160");
  EXPECT(jsonOr(v, "gpu", "") == "Test GPU" && jsonOr(v, "cpu", "") == "Test CPU" && jsonOr(v, "cores", 0) == 16);
  EXPECT(jsonOr(v, "memory", "") == "32.0 GB" && jsonOr(v, "os", "") == "Windows 11 (build 26300)");
  EXPECT(jsonOr(v, "display", "") == "desktop" && jsonOr(v, "view", "") == "3D" && jsonOr(v, "input", "") == "none");
  // The view switch republishes with the current view; the channel keeps the newest for late clients.
  s.view = "2D";
  EXPECT(d.accept(machine::systemData(s, 20), false).kind == channel::DebugResult::kData);
  const std::string* latest = d.latestData("core.system");
  EXPECT(latest && jsonOr(nlohmann::json::parse(*latest, nullptr, false)["values"], "view", "") == "2D");
  // Unknown parts are null.
  v = nlohmann::json::parse(machine::systemData(machine::SystemInfo{}, 0), nullptr, false)["values"];
  EXPECT(v["screen"].is_null() && v["gpu"].is_null() && v["cores"].is_null() && v["memory"].is_null());
  EXPECT(machine::formatGigabytes(1536ull << 20) == "1.5 GB");
}

#include "page_channel_tests.h"
#include "recorded_input_authority_tests.h"
#include "recorded_input_lane_tests.h"
#include "recorded_mouse_tests.h"
#include "hand_timeline.h"
#include <fstream>

static void testHandTimelineFiles() {
  using namespace handtimeline;
  std::atomic<bool> cancel{false};
  wchar_t id[33]{};
  swprintf_s(id, L"%032lx", GetCurrentProcessId());
  EXPECT(validTicket(id) && !validTicket(L"../trace.json"));
  EXPECT(!publishFile(LR"(\\.\pipe\diagnostic)", id, "never write", cancel));
  wchar_t testRoot[1024]{};
  const DWORD len = GetEnvironmentVariableW(L"APP_TEST_ROOT", testRoot, _countof(testRoot));
  if (len && len < _countof(testRoot)) {
    auto root = std::filesystem::canonical(testRoot).make_preferred();
    if (!root.has_filename()) root = root.parent_path();
    const auto dir = root / (L"hand-timeline-" + std::wstring(id));
    const auto pending = dir / (L"pending-" + std::wstring(id));
    std::error_code error;
    const bool created = std::filesystem::create_directory(dir, error);
    EXPECT(created);
    if (!created) return; // A collision is not ours to write or remove.
    {
      FileHandle existing(CreateFileW(pending.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr));
      EXPECT(static_cast<bool>(existing));
      if (!existing) return;
      DWORD bytes = 0;
      EXPECT(WriteFile(existing.get(), "untouched", 9, &bytes, nullptr) && bytes == 9);
    }
    EXPECT(!publishFile(root, id, "cannot overwrite", cancel));
    { std::ifstream existing(pending); std::string text; existing >> text; EXPECT(text == "untouched"); }
    std::filesystem::remove(pending);
    std::filesystem::remove(dir);
    const bool published = publishFile(root, id, "numeric trace", cancel);
    EXPECT(published);
    if (!published) return;
    { std::ifstream ready(dir / L"trace.json"); std::string text; std::getline(ready, text); EXPECT(text == "numeric trace"); }
    EXPECT(!std::filesystem::exists(pending));
    std::filesystem::remove(dir / L"trace.json");
    std::filesystem::remove(dir);
  } else if (GetEnvironmentVariableW(L"APP_REQUIRE_HAND_TIMELINE_FIXTURE", nullptr, 0)) {
    std::fputs("Hand-timeline export fixture requires managed APP_TEST_ROOT\n", stderr);
    EXPECT(false);
  } else std::puts("Hand-timeline file fixture skipped: run in managed APP_TEST_ROOT");

  // Simulate a filesystem call that does not return until *after* writer destruction.
  auto release = std::make_shared<std::atomic<bool>>(false);
  auto cancelled = std::make_shared<std::atomic<bool>>(false);
  const auto begin = std::chrono::steady_clock::now();
  {
    WriterTask task([release, cancelled](WriterTask::Control& control) {
      while (!*release) Sleep(5);
      *cancelled = control.cancel.load();
    });
  }
  EXPECT(std::chrono::steady_clock::now() - begin < std::chrono::seconds(2));
  *release = true;
  for (int i = 0; i < 100 && !*cancelled; ++i) Sleep(5);
  EXPECT(cancelled->load());
}

static void testHandTimeline() {
  using namespace handtimeline;
  const auto full = ImageCopy::submitted(3, 100, 100, 100, 100);
  const auto overlap = ImageCopy::submitted(4, 99, 100, 100, 100);
  EXPECT(full.id == 3 && full.whole);
  EXPECT(overlap.id == 4 && !overlap.whole);
  Buffer buffer(2);
  buffer.put({copy, overlap.id, 9, overlap.whole, 0, 1});
  buffer.put({present, 11, overlap.id, overlap.whole, 0, 2});
  buffer.put({present, 12, overlap.id, overlap.whole, 0, 3});
  const auto events = buffer.finish();
  EXPECT(events.size() == 2 && buffer.drops(present) == 1);
  EXPECT(events.size() == 2 && events[1].b == events[0].a && !events[1].c);
  EXPECT(!buffer.active());
  PageQuota quota;
  for (uint32_t i = 0; i < PageQuota::maxRecords; ++i) EXPECT(quota.next() == PageQuota::data);
  EXPECT(quota.next() == PageQuota::unknownTail);
  for (int i = 0; i < 9; ++i) EXPECT(quota.next() == PageQuota::discard);
  Buffer pageTrace;
  pageTrace.markPageTailUnknown(); // Bridge admitted, but no positive end-of-stream marker.
  pageTrace.finish();             // Cutoff can precede an in-flight quota notification.
  EXPECT(pageTrace.pageTailUnknown() && pageTrace.drops(pageIpc) == 0);
  EXPECT(!buffer.pageTailUnknown()); // No page bridge, so no renderer tail.
  PresentMatches matches;
  matches.present(12, 1); matches.present(13, 3);  // attempt 2 failed
  EXPECT(matches.take(11) == 0 && matches.take(12) == 1 && matches.take(12) == 0);
  matches.disjoint();
  EXPECT(matches.take(13) == 0);
  matches.present(14, 4); matches.present(14 + 128, 5);
  EXPECT(matches.take(14) == 0 && matches.take(14 + 128) == 5);
  Buffer provider(10);
  for (uint32_t cam : {0u, 1u}) {
    providerTiming(provider, 2, {sizeof(XrbHandTimingV1), XRB_HAND_TIMING_CAMERA, cam, 7, 0, 100.0 + cam, 0});
    providerTiming(provider, 2, {sizeof(XrbHandTimingV1), XRB_HAND_TIMING_MEMBER, cam, 7, 19, 102, 0});
  }
  providerTiming(provider, 2, {sizeof(XrbHandTimingV1), XRB_HAND_TIMING_INFERENCE, 0, 0, 19, 103, 113});
  provider.put({raw, 2, 1, 19, 0, 114, 101});  // genuine empty observation
  provider.put({wire, 2, 1, 599, 0, 115});
  const auto trace = provider.finish();
  EXPECT(trace.size() == 7);
  EXPECT(trace.size() == 7 && trace[0].b != trace[2].b && trace[0].c == trace[2].c);
  EXPECT(trace.size() == 7 && trace[4].b == trace[5].c && trace[5].b == trace[6].b);
}

// The selected screen of a managed run, with scripted observations: what Windows says changes between the steps.
static void testMonitorPlacement() {
  using placement::Outcome;
  const std::wstring panelA = L"\\\\?\\DISPLAY#AAA0001#5&1&0&UID1#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}";
  const std::string a = placement::targetKey(panelA), b = placement::targetKey(L"\\\\?\\DISPLAY#BBB0002#5&1&0&UID2#{e6f07b5f}");
  std::wstring lower = panelA;
  for (wchar_t& c : lower) if (c >= L'A' && c <= L'Z') c = wchar_t(c + 32);
  // The same value as monitorTargetKey() in the control panel (monitors.test.ts holds the same pair).
  EXPECT(placement::targetKey(L"\\\\?\\DISPLAY#XRB0001#1&2&3&UID4#{00000000}") == "f8486f64e2438a3eaf16df0f1dad802093949fb4c9fa7f066b8f125c6c5fa171");
  EXPECT(placement::validKey(a) && a != b && placement::targetKey(lower) == a);
  EXPECT(placement::targetKey(L"").empty() && placement::targetKey(L"short").empty() && placement::targetKey(L"with a space in it").empty() && placement::targetKey(std::wstring(128, L'x')).empty());
  const RECT left{0, 0, 1920, 1080}, right{1920, 0, 3840, 1080};
  const placement::Screen one{left, L"\\\\.\\DISPLAY1", a}, two{right, L"\\\\.\\DISPLAY2", b}, unknown{left, L"\\\\.\\DISPLAY1", ""};
  EXPECT(placement::resolve(a, {two, one}).outcome == Outcome::ok && placement::resolve(b, {one, two}).rect.left == 1920);
  EXPECT(placement::resolve(a, {two}).outcome == Outcome::unavailable && placement::resolve(a, {unknown}).outcome == Outcome::unavailable);
  EXPECT(placement::resolve(a, {one, {right, L"\\\\.\\DISPLAY2", a}}).outcome == Outcome::ambiguous);
  EXPECT(placement::resolve("", {unknown}).outcome == Outcome::unavailable && placement::resolve("0", {one}).outcome == Outcome::unavailable);

  struct Run { Outcome outcome; int created = 0, shown = 0; RECT rect{}; };
  // screens[n] is what the n-th look finds (the last one stays); the window is on `device` at each look at it.
  auto run = [&](std::vector<std::vector<placement::Screen>> screens, std::vector<std::wstring> device) {
    Run r; size_t look = 0, at = 0;
    const placement::Observations observe{[&] { return screens[(std::min)(look++, screens.size() - 1)]; }, [&](HWND) { return device[(std::min)(at++, device.size() - 1)]; }};
    r.outcome = placement::place(b, observe, [&](const RECT& rect) { r.created++; r.rect = rect; return HWND(1); }, [&] { r.shown++; }).outcome;
    return r;
  };
  Run r = run({{one, two}}, {L"\\\\.\\display2"});
  EXPECT(r.outcome == Outcome::ok && r.created == 1 && r.shown == 1 && r.rect.left == 1920);
  // Renumbered: the same display under another name and position.
  r = run({{{left, L"\\\\.\\DISPLAY1", b}, {right, L"\\\\.\\DISPLAY2", a}}}, {L"\\\\.\\DISPLAY1"});
  EXPECT(r.outcome == Outcome::ok && r.rect.left == 0);
  // Gone or replaced under the same name since the display opened: no window at all.
  r = run({{one}}, {L"\\\\.\\DISPLAY1"});
  EXPECT(r.outcome == Outcome::unavailable && !r.created && !r.shown);
  r = run({{one, {right, L"\\\\.\\DISPLAY2", a}}}, {L"\\\\.\\DISPLAY2"});
  EXPECT(r.outcome == Outcome::unavailable && !r.created);
  // Replaced, cloned or disconnected once the window exists: it is never shown.
  r = run({{one, two}, {one, {right, L"\\\\.\\DISPLAY2", ""}}}, {L"\\\\.\\DISPLAY2"});
  EXPECT(r.outcome == Outcome::unavailable && r.created == 1 && !r.shown);
  r = run({{one, two}, {{left, L"\\\\.\\DISPLAY1", b}, two}}, {L"\\\\.\\DISPLAY2"});
  EXPECT(r.outcome == Outcome::ambiguous && !r.shown);
  // Windows put the window elsewhere, or moved it while it was shown.
  r = run({{one, two}}, {L"\\\\.\\DISPLAY1"});
  EXPECT(r.outcome == Outcome::mismatch && !r.shown);
  r = run({{one, two}}, {L"\\\\.\\DISPLAY2", L"\\\\.\\DISPLAY1"});
  EXPECT(r.outcome == Outcome::mismatch && r.shown == 1);
  r = run({{one, two}}, {L""});
  EXPECT(r.outcome == Outcome::mismatch && !r.shown);

  const std::string launch(32, 'a');
  EXPECT(placement::record(launch, Outcome::ok) == "@monitor-placement {\"v\":1,\"launch\":\"" + launch + "\",\"ok\":true}");
  EXPECT(placement::record(launch, Outcome::mismatch) == "@monitor-placement {\"v\":1,\"launch\":\"" + launch + "\",\"ok\":false,\"code\":\"mismatch\"}");
  EXPECT(placement::validLaunch(launch) && !placement::validLaunch("a") && !placement::validLaunch(std::string(32, 'G')));

  // The built-in display itself: a managed screen that is not there refuses to open, the primary and a number still open.
  if (placement::live().screens().empty()) return;  // no display in this session
  plugins::Catalog catalog;
  providers::Sink sink;
  auto open = [&](const std::string& config, XrbDisplayInfo* info, std::string* error) {
    providers::Display display;
    return providers::openDisplay("desktop", "desktop", catalog, [&](const std::string&) { return config; }, &sink, &display, info, error);
  };
  XrbDisplayInfo info{};
  std::string error;
  EXPECT(open("{}", &info, &error) && info.has_monitor == 1);
  const int primaryLeft = info.monitor_left, primaryRight = info.monitor_right;
  EXPECT(open("{\"monitor\":99}", &info, &error) && info.monitor_left == primaryLeft && info.monitor_right == primaryRight);
  EXPECT(!open("{\"monitor\":0,\"managedMonitor\":\"" + std::string(64, '0') + "\"}", &info, &error) && error.find("selected monitor") != std::string::npos);
  EXPECT(!open("{\"managedMonitor\":0}", &info, &error));
}

int main(int argc, char** argv) {
  if (argc == 2 && std::string(argv[1]) == "args") {
    testArgs();
    std::printf("%s (%d failures)\n", g_failures ? "FAILED" : "argument tests passed", g_failures);
    return g_failures ? 1 : 0;
  }
  if (argc == 2 && std::string(argv[1]) == "frame-governor") {
    testFrameGovernor();
    testFrameGovernorSwitch();
    testFramePacer();
    testFramePacerInputs();
    testGovernorHold();
    std::printf("%s (%d failures)\n", g_failures ? "FAILED" : "frame governor tests passed", g_failures);
    return g_failures ? 1 : 0;
  }
  if (argc == 2 && std::string(argv[1]) == "hand-timeline") {
    testHandTimeline();
    testHandTimelineFiles();
    testPluginCatalog();
    return g_failures ? 1 : 0;
  }
  testHandTimeline();
  testHandTimelineFiles();
  g_failures += testRecordedInputAuthority();
  g_failures += testRecordedInputLane();
  g_failures += testRecordedMouse();
  testDebugValidation();
  testDebugRetentionAndWatch();
  testDebugCoreTopics();
  testDebugChannelLoopback();
  pageChannelTests();
  testMachineTopic();
  testGpuCounters();
  testSystemRecord();
  testHandProfiles();
  testShellPolicy();
  testPluginAbi();
  testChannelV2();
  testRecordReplay();
  testPluginCatalog();
  testHostConfig();
  testMonitorPlacement();
  testProviderFailures();
  testStatusReport();
  testWebSocket();
  testArgs();
  testFrameGovernor();
  testFrameGovernorSwitch();
  testFramePacer();
  testFramePacerInputs();
  testGovernorHold();
  testFaviconPixels();
  testResolveAppPath();
  std::printf("%s (%d failures)\n", g_failures ? "FAILED" : "all host tests passed", g_failures);
  return g_failures ? 1 : 0;
}
