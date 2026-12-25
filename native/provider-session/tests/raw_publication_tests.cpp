#include "raw_hand_publications.h"
#include "../published_frame.h"
#include <iostream>
#include <limits>
#include <chrono>
#include <stdexcept>
using rawhands::Json;
void check(bool v, const char* text) { if (!v) throw std::runtime_error(text); }
int serve() {
  std::string line; if (!std::getline(std::cin, line)) return 2;
  auto boot = Json::parse(line); rawhands::Observer observer;
  if (!observer.start(boot, 2)) return 2;
  auto receipt = observer.receipt(); receipt["sources"] = {"fixture-app", "fixture-hands"}; std::cout << receipt.dump() << std::endl;
  session::Frames latest;
  auto app = rawhands::beforeLive(observer, 0, [](const XrbHandFrame&, double) {});
  auto hands = rawhands::beforeLive(observer, 1, [&](const XrbHandFrame& f, double now) { std::string why; latest.publish(f, now, &why); });
  while (std::getline(std::cin, line)) {
    auto command = Json::parse(line);
    if (command.value("stop", false)) break;
    std::array<XrbHand, 255> data{};
    for (size_t i = 0; i < data.size(); ++i) { data[i].id = static_cast<int32_t>(i); data[i].handedness = -1; data[i].reserved = 123; }
    const auto count = command.value("hands", 1u); if (count > 255) return 2;
    for (int i = 0; i < command.value("publish", 1); ++i) {
      XrbHandFrame f{sizeof(f), 7, channel::hostTimeMs(), 60, count, data.data()};
      if (command.value("producer", 0) == 0) app(f); else hands(f);
      data[0].keypoints[0] += .001f;
    }
    std::cout << "done" << std::endl;
  }
  observer.finish(); return 0;
}
int main(int argc, char**) {
  try {
    if (argc > 1) return serve();
    std::array<XrbHand, 255> data{};
    for (size_t i = 0; i < data.size(); ++i) { data[i].id = static_cast<int32_t>(i); data[i].handedness = -1; data[i].reserved = 0xabcd; data[i].keypoints[0] = -0.f; data[i].palm[0] = .125f; }
    for (uint32_t count : {0u, 1u, 2u, 255u}) {
      rawhands::Collector c(2); rawhands::Record r;
      XrbHandFrame f{sizeof(f), 7, 100, 60, count, count ? data.data() : nullptr};
      c.publish(0, f, 101); c.publish(0, f, 101); c.publish(1, f, 102);
      check(c.pop(r) && !r.gap && r.count == count && r.sequence == 1, "complete publication");
      check(!count || !memcmp(r.hands.data(), data.data(), count * 456), "all bytes including reserved and signed zero");
      check(c.pop(r) && r.sequence == 2 && r.capture == 100, "equal time/repeated poses retained");
      check(c.pop(r) && r.source == 1 && r.sequence == 1, "dedicated per-source counter");
    }
    // The same adapter seam runs before app remapping and the Hands newest-frame slot.
    for (int producer : {0, 1}) {
      rawhands::Collector c(1); session::Frames latest;
      auto sink = rawhands::beforeLive(c, 0, [&](const XrbHandFrame& f, double now) {
        if (producer == 0) data[0].id = 999; else { std::string why; latest.publish(f, now, &why); }
      });
      data[0].id = 7; XrbHandFrame f{sizeof(f), 7, 100, 60, 1, data.data()}; sink(f); data[0].id = 42;
      rawhands::Record r; check(c.pop(r) && r.hands[0].id == 7, "owned before live mutation and borrowed return");
    }
    data[0].id = 0;
    { rawhands::Collector c(1); rawhands::Record r; XrbHandFrame f{sizeof(f), 7, 100, 60, 256, data.data()};
      c.publish(0, f, 101); check(c.pop(r) && r.gap && r.size == 0, "header rejected before bounded reads");
      f.count = 2; data[0].keypoints[3] = 2; c.publish(0, f, 101);
      check(c.pop(r) && r.gap && r.joint == 0 && r.sequence == 2, "malformed peer is a whole raw gap"); data[0].keypoints[3] = 0;
      // A tracker score a little over 1 (1.0408, the highest on the Oct 8 2026 rig recording) is intact, not a gap.
      data[0].keypoints[20 * 4 + 3] = 1.0408f; c.publish(0, f, 101);
      check(c.pop(r) && !r.gap && r.count == 2 && r.hands[0].keypoints[20 * 4 + 3] == 1.0408f, "tracker score a little over 1 published intact");
      data[0].keypoints[20 * 4 + 3] = 0;
      f.count = 0; f.hands = nullptr; c.publish(0, f, 101); check(c.pop(r) && !r.gap && r.count == 0, "genuine empty intact");
      f.capture_time_ms = 99; c.publish(0, f, 101); check(c.pop(r) && r.gap && c.ended(), "backwards clock retires"); }
    { rawhands::Collector c(1); XrbHandFrame f{sizeof(f), 0, 100, 60, 0, nullptr};
      for (int i = 0; i < 65; ++i) c.publish(0, f, 101);
      check(c.ended(), "bounded overflow"); rawhands::Record r; int count = 0; while (c.pop(r)) { check(r.sequence == ++count, "accepted prefix order"); }
      auto end = c.terminal(); check(count == 64 && end["reason"] == "observation-overflow" && end["lastSequences"][0] == 64, "terminal outside full queue");
      check(c.terminal().is_null(), "exactly one terminal"); }
    { rawhands::Collector c(1); XrbHandFrame f{sizeof(f), 0, 100, 60, 0, nullptr};
      c.holdAdmissionForTest([&] { std::thread t([&] { c.publish(0, f, 101); }); t.join(); }); check(c.ended(), "contention never waits"); }
    { rawhands::Collector c(1); c.retire(rawhands::End::sourceRetired); rawhands::Record r; XrbHandFrame f{sizeof(f), 0, 100, 60, 0, nullptr};
      c.publish(0, f, 101); check(!c.pop(r) && c.terminal()["drainComplete"] == true, "retirement refuses late callback"); }
    {
      rawhands::Collector c(2); rawhands::Record r; rawhands::Frontier receipt;
      XrbHandFrame f{sizeof(f), 0, 100, 60, 0, nullptr};
      c.publish(0, f, 101); c.publish(1, f, 102);
      check(c.next(r, receipt, 7) == rawhands::Next::observation && r.source == 0, "frontier waits behind accepted records");
      c.publish(0, f, 103);
      check(c.next(r, receipt, 7) == rawhands::Next::observation && r.source == 1, "both captured source tails drain");
      check(c.next(r, receipt, 7) == rawhands::Next::frontier && receipt.request == 7 && receipt.sequences[0] == 1 && receipt.sequences[1] == 1, "frontier excludes later publications");
      check(c.pop(r) && r.source == 0 && r.sequence == 2, "frontier leaves acquisition live");
      c.publish(0, f, 104);
      check(c.next(r, receipt, 8) == rawhands::Next::observation, "another frontier waits for its own records");
      c.retire(rawhands::End::transportLost);
      check(c.next(r, receipt, 8) == rawhands::Next::empty && c.terminal()["drainComplete"] == false, "lost observation never certifies a frontier");
    }
    // Report synthetic callback cost only, not hardware latency.
    for (uint32_t hands : {2u, 255u}) {
      rawhands::Collector c(1); rawhands::Record r; std::vector<double> times;
      for (int i = 0; i < 1000; ++i) { XrbHandFrame f{sizeof(f), 7, 100, 60, hands, data.data()}; auto t = std::chrono::steady_clock::now(); c.publish(0, f, 101); times.push_back(std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now() - t).count()); check(c.pop(r), "benchmark sample"); }
      std::sort(times.begin(), times.end()); std::cout << "hands=" << hands << " bytes=" << hands * 456 + 32 << " callback_us_p50=" << times[500] << " p99=" << times[990] << " max=" << times.back() << '\n';
    }
    std::cout << "raw publications: both seams, lifetime, counts, order, gaps, overflow, contention, retirement passed\n"; return 0;
  } catch (const std::exception& e) { std::cerr << e.what() << '\n'; return 1; }
}
