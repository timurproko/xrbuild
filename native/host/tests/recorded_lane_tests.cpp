// CEF/device-free tests of the exact ownership/lifetime model used by BrowserBridge.
#include "recorded_lane.h"
#include "recorded_mouse.h"
#include <cstdio>

namespace {
int failures = 0;
#define CHECK(x) do { if (!(x)) { std::printf("line %d: %s\n", __LINE__, #x); ++failures; } } while (0)
using Tx = recordedinput::LaneTransaction;
using Lane = recordedinput::Lane<recordedinput::mouse::Policy, recordedinput::mouse::Plan>;
Lane::Entry entry(Tx::Kind kind, bool release = false) {
  Lane::Entry e; e.kind = kind; e.op = 1; e.release = release; e.deferred = {{"role", "adopt"}}; return e;
}
void slotsAndKinds() {
  Lane a{"mouse", 0, 256}, b{"other", 1, 256};
  CHECK(a.message("-armed") == "recorded-input-mouse-armed"); CHECK(b.message() == "recorded-input-other");
  const auto data = a.store("doc", 0, entry(Tx::Consumer));
  const auto cancel = a.store("doc", 1, entry(Tx::Blur), 100, 1500);
  CHECK(data != cancel); CHECK(a.slotOf("doc", data) == 0); CHECK(a.slotOf("doc", cancel) == 1);
  CHECK(a.slotOf("foreign", cancel) == -1); CHECK(b.slotOf("doc", data) == -1);
  CHECK(!a.tx[0]->cleanup && !a.tx[0]->native()); CHECK(a.tx[1]->cleanup && a.tx[1]->native());
  CHECK(!a.takeNative("doc", cancel));
  a.convertLost(); CHECK(a.tx[1]->kind == Tx::Lost); CHECK(a.tx[1]->deferred.is_null());
  CHECK(a.tx[1]->deadlineMs == 1600); // loss must never start/extend the deadline
  CHECK(!a.expire("foreign", cancel, 1600)); CHECK(!a.expire("doc", cancel + 1, 1600));
  CHECK(!a.expire("doc", cancel, 1599)); CHECK(a.expire("doc", cancel, 1600));
  CHECK(a.slotOf("doc", cancel) == -1); CHECK(a.slotOf("doc", data) == 0);
  const auto next = a.store("doc", 1, entry(Tx::Takeover), 2000, 1500); CHECK(next > cancel);
  CHECK(!a.expire("doc", cancel, 5000)); CHECK(a.slotOf("doc", next) == 1);
  CHECK(b.store("doc", 1, entry(Tx::Takeover)) == 1); // independent token domain
}
void cleanupMatrix() {
  for (const auto* kind : {"pause", "blur", "release", "takeover"})
    for (const auto* interleave : {"none", "live-move", "live-up", "live-down", "focus-loss"}) {
      Lane lane{"mouse", 0, 256}; std::vector<std::pair<std::string, uint64_t>> disarmed;
      lane.disarm = [&](const std::string& id, uint64_t token) { disarmed.emplace_back(id, token); };
      recordedinput::mouse::LiveInput live; live.action = live.Down; live.heldAfter = 1;
      // A held physical button supplies the live-up interleaving that clears the old ownership address.
      if (std::string(kind) == "takeover") CHECK(lane.policy.live(live));
      lane.policy.acquire(); lane.scope = "doc";
      if (std::string(kind) != "takeover") CHECK(!lane.policy.live(live));
      if (std::string(kind) == "release") (void)lane.policy.release();
      auto e = entry(std::string(kind) == "takeover" ? Tx::Takeover : std::string(kind) == "blur" ? Tx::Blur : Tx::Consumer, std::string(kind) == "release");
      const auto token = lane.store("doc", 1, std::move(e), 100, 1500);
      CHECK(lane.tx[1]->cleanup); CHECK(lane.tx[1]->deadlineMs == 1600); // already bounded before loss
      const std::string event = interleave;
      if (event == "live-move") { live.action = live.Move; (void)lane.policy.live(live); }
      if (event == "live-down") { live.action = live.Down; (void)lane.policy.live(live); }
      if (event == "live-up") {
        live.action = live.Up; live.heldAfter = 0; bool neutral = false; (void)lane.policy.live(live, &neutral);
        if (neutral && !lane.policy.gated()) lane.scope.clear(); // BrowserBridge::liveNeutral's exact ownership rule
      }
      // Focus loss leaves the already cancelling association intact, including its original deadline.
      const auto address = lane.tx[1]->scope; lane.convertLost();
      CHECK(lane.tx[1]->scope == address && address == "doc"); CHECK(lane.tx[1]->token == token); CHECK(lane.tx[1]->deadlineMs == 1600);
      CHECK(!lane.expire(address, token, 1599)); CHECK(disarmed.empty());
      CHECK(lane.expire(address, token, 1600)); lane.abandon(address, true);
      CHECK(disarmed.size() == 1 && disarmed[0].first == "doc" && disarmed[0].second == token);
      CHECK(lane.slotOf(address, token) == -1); CHECK(!lane.expire(address, token, 2000)); CHECK(disarmed.size() == 1);
      CHECK(!lane.policy.gated());
      live.action = live.Up; live.heldAfter = 0; (void)lane.policy.live(live); // neutral, not a restored press
      live.action = live.Down; live.heldAfter = 1; CHECK(lane.policy.live(live));
      live.action = live.Up; live.heldAfter = 0; CHECK(lane.policy.live(live));
      std::printf("cleanup lifetime: %s / %s passed\n", kind, interleave);
    }
}
void endings() {
  for (const auto* reason : {"confirm", "failure", "cancel", "expiry", "lane-loss", "focus-loss", "abandon", "document-replacement", "slot-replacement"}) {
    Lane lane{"mouse", 0, 256}; int count = 0;
    lane.disarm = [&](const std::string& id, uint64_t token) { CHECK(id == "doc" && token == 1); ++count; };
    lane.store("doc", 1, entry(Tx::Consumer, true), 10, 5000); lane.scope.clear();
    const std::string end = reason;
    if (end == "expiry") CHECK(lane.expire("doc", 1, 5010));
    else if (end == "lane-loss") { lane.convertLost(); CHECK(lane.expire("doc", 1, 5010)); }
    else if (end == "abandon" || end == "document-replacement") lane.abandon("doc");
    else if (end == "slot-replacement") { lane.store("replacement", 1, entry(Tx::Takeover)); lane.disarm = {}; lane.finish(1); }
    else CHECK(lane.finish(1));
    CHECK(count == 1); CHECK(!lane.finish(1)); CHECK(!lane.takeNative("doc", 1)); CHECK(count == 1);
  }
  // Data cancellation is bounded too, without consuming the reserved slot.
  Lane data{"mouse", 0, 256}; auto e = entry(Tx::Consumer); e.cleanup = true;
  data.store("doc", 0, std::move(e), 100, 5000); CHECK(data.tx[0]->deadlineMs == 5100);
  data.convertLost(0); CHECK(data.expire("doc", 1, 5100));
}
}
int main() {
  slotsAndKinds(); cleanupMatrix(); endings();
  std::printf("recorded per-kind lane: %s\n", failures ? "FAILED" : "passed");
  return failures ? 1 : 0;
}
