// CEF/device-free tests of the exact lane bookkeeping used by BrowserBridge.
#include "recorded_lane.h"
#include "recorded_mouse.h"
#include <cstdio>

namespace {
int failures = 0;
#define CHECK(x) do { if (!(x)) { std::printf("line %d: %s\n", __LINE__, #x); ++failures; } } while (0)
using Tx = recordedinput::LaneTransaction;
using Lane = recordedinput::Lane<recordedinput::mouse::Policy, recordedinput::mouse::Plan>;
Lane::Entry entry(Tx::Kind kind, uint64_t op = 1) {
  Lane::Entry e; e.kind = kind; e.op = op; e.deferred = {{"role", "adopt"}}; return e;
}
void slotsAndKinds() {
  Lane a{"mouse", 0, 256}, b{"other", 1, 256};
  CHECK(a.message("-armed") == "recorded-input-mouse-armed");
  CHECK(b.message() == "recorded-input-other");
  const auto data = a.store("doc", 0, entry(Tx::Consumer));
  const auto cancel = a.store("doc", 1, entry(Tx::Blur));
  CHECK(data != cancel); CHECK(a.slotOf("doc", data) == 0); CHECK(a.slotOf("doc", cancel) == 1);
  CHECK(a.slotOf("foreign", cancel) == -1); CHECK(b.slotOf("doc", data) == -1);
  CHECK(!a.tx[0]->native()); CHECK(a.tx[1]->native());
  CHECK(!a.takeNative("doc", cancel)); // ordinary blur is not an expiring takeover
  CHECK(a.convertLost()); // a blur gains its deadline on core loss
  CHECK(!a.convertLost()); // already Lost: never extend the deadline
  CHECK(a.tx[1]->deferred.is_null());
  CHECK(!a.takeNative("foreign", cancel)); CHECK(!a.takeNative("doc", cancel + 1));
  auto expired = a.takeNative("doc", cancel); CHECK(expired && expired->kind == Tx::Lost);
  CHECK(a.slotOf("doc", cancel) == -1); CHECK(a.slotOf("doc", data) == 0); // reserved slot does not consume data
  CHECK(!a.takeNative("doc", cancel)); // duplicate timer/receipt
  const auto next = a.store("doc", 1, entry(Tx::Takeover)); CHECK(next > cancel);
  CHECK(!a.convertLost()); // takeover keeps its original deadline, even when it becomes Lost
  CHECK(a.tx[1]->kind == Tx::Lost); CHECK(a.tx[1]->token == next);
  CHECK(!a.takeNative("doc", cancel)); CHECK(a.slotOf("doc", next) == 1); // old timer cannot disarm replacement
  CHECK(b.store("doc", 1, entry(Tx::Takeover)) == 1); // independent token domain
  CHECK(b.tx[1]->kind == Tx::Takeover); CHECK(a.tx[1]->kind == Tx::Lost);
}
void expiryAndLiveResync(Tx::Kind initial) {
  Lane lane{"mouse", 0, 256};
  recordedinput::mouse::LiveInput live; live.action = live.Down; live.heldAfter = 1;
  CHECK(lane.policy.live(live));
  lane.policy.acquire(); lane.scope = "doc";
  auto tx = entry(initial); tx.plan = lane.policy.takeover(); CHECK(!tx.plan.empty());
  const auto token = lane.store("doc", 1, std::move(tx));
  if (initial != Tx::Lost) CHECK(lane.convertLost() == (initial != Tx::Takeover));
  auto expired = lane.takeNative("doc", token); CHECK(expired && expired->kind == Tx::Lost);
  lane.abandon("foreign", true); CHECK(lane.policy.gated());
  lane.abandon("doc", true); // deadline's end state: free gate, not false live restoration
  CHECK(!lane.policy.gated()); CHECK(lane.policy.awaitingResync()); CHECK(lane.scope == "doc");
  CHECK(lane.slotOf("doc", token) == -1); CHECK(!lane.takeNative("doc", token));
  live.action = live.Move; CHECK(!lane.policy.live(live));
  live.action = live.Up; live.heldAfter = 0; bool neutral = false;
  CHECK(!lane.policy.live(live, &neutral)); CHECK(neutral); CHECK(!lane.policy.awaitingResync());
  live.action = live.Move; CHECK(lane.policy.live(live));
  lane.policy.acquire(); lane.scope = "doc"; // a later adoption is not source-busy
  const auto replacement = lane.store("doc", 1, entry(Tx::Takeover)); CHECK(replacement > token);
  CHECK(!lane.takeNative("doc", token)); CHECK(lane.policy.gated());
  lane.abandon("doc"); CHECK(lane.scope.empty()); CHECK(!lane.tx[0] && !lane.tx[1]);
}
}
int main() {
  slotsAndKinds();
  for (auto kind : {Tx::Takeover, Tx::Consumer, Tx::Blur, Tx::Lost}) expiryAndLiveResync(kind);
  std::printf("recorded per-kind lane: %s\n", failures ? "FAILED" : "passed");
  return failures ? 1 : 0;
}
