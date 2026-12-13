// CEF/device-free tests of the exact ownership/lifetime model used by BrowserBridge.
#include "recorded_lane.h"
#include "recorded_mouse.h"
#include "recorded_hands.h"
#include <cstdio>

namespace {
int failures = 0;
#define CHECK(x) do { if (!(x)) { std::printf("line %d: %s\n", __LINE__, #x); ++failures; } } while (0)
using Tx = recordedinput::LaneTransaction;
using Lane = recordedinput::Lane<recordedinput::mouse::Policy, recordedinput::mouse::Plan>;
using End = Lane::End;
template <class L = Lane> typename L::Entry entry(Tx::Kind kind, bool release = false) {
  typename L::Entry e; e.kind = kind; e.op = 1; e.release = release; e.deferred = {{"role", "adopt"}}; return e;
}
void slotsAndKinds() {
  const nlohmann::json permit = {{"targetId", "target"}, {"consumerEpoch", "document"}};
  const auto bind = recordedinput::consumerBinding(permit);
  // Main's already-built runtime rejects ANY fourth bind field, before ready.
  CHECK(bind.size() == 3 && bind.at("version") == 1 && bind.at("type") == "bind" && bind.at("permit") == permit);
  CHECK(!bind.contains("kindResults"));
  Lane a{"mouse", 0, 256}, b{"other", 1, 256};
  CHECK(a.message("-armed") == "recorded-input-mouse-armed"); CHECK(b.message() == "recorded-input-other");
  const auto data = a.store("doc", 0, entry(Tx::Consumer));
  const auto cancel = a.store("doc", 1, entry(Tx::Blur), 100, 1500);
  CHECK(data != cancel); CHECK(a.slotOf("doc", data) == 0); CHECK(a.slotOf("doc", cancel) == 1);
  CHECK(a.slotOf("foreign", cancel) == -1); CHECK(b.slotOf("doc", data) == -1);
  CHECK(!a.tx[0]->cleanup && !a.tx[0]->native()); CHECK(a.tx[1]->cleanup && a.tx[1]->native());
  a.convertLost(); CHECK(a.tx[1]->kind == Tx::Lost); CHECK(a.tx[1]->deferred.is_null()); CHECK(a.tx[1]->deadlineMs == 1600);
  CHECK(!a.expire("foreign", cancel, 1600)); CHECK(!a.expire("doc", cancel + 1, 1600));
  CHECK(!a.expire("doc", cancel, 1599)); CHECK(a.expire("doc", cancel, 1600));
  CHECK(!a.tx[0] && !a.tx[1]); CHECK(a.lastError == "cleanup-unverified"); // failure frees BOTH associations
  const auto next = a.store("replacement", 1, entry(Tx::Takeover), 2000, 1500); CHECK(next > cancel);
  CHECK(!a.expire("doc", cancel, 5000)); CHECK(a.slotOf("replacement", next) == 1);
  CHECK(b.store("doc", 1, entry(Tx::Takeover)) == 1);
}
bool live(recordedinput::mouse::Policy& p, const recordedinput::mouse::LiveInput& v, bool* neutral = nullptr) { return p.live(v, neutral); }
bool live(recordedinput::hands::Policy& p, const recordedinput::mouse::LiveInput& v, bool* neutral = nullptr) {
  // Model the runtime's verified fresh-capture handshake for the shared policy table only.
  if (v.action == v.Up && p.awaitingResync()) { p.resync(); if (neutral) *neutral = true; }
  return !p.gated() && !p.awaitingResync();
}
template <class L> void cleanupMatrix(const char* name) {
  using End = typename L::End;
  int rows = 0;
  for (const auto* kind : {"pause", "blur", "release", "takeover", "seek", "range", "end"})
    for (const auto* interrupt : {"none", "live-move", "live-up", "live-down", "focus-loss", "hash", "navigation", "core-lane-loss", "caller-abort"})
      for (const auto* receipt : {"on-time", "late", "never"}) {
        L lane{name, 0, 256}; int disarmed = 0, diagnostics = 0;
        lane.disarm = [&](const std::string& id, uint64_t token) { CHECK(id == "doc" && token == 1); ++disarmed; };
        lane.unverified = [&](int, const auto&) {
          CHECK(!lane.policy.gated() && !lane.policy.awaitingResync()); CHECK(!lane.tx[0] && !lane.tx[1]); ++diagnostics;
        };
        recordedinput::mouse::LiveInput input; input.action = input.Down; input.heldAfter = 1;
        if (std::string(kind) == "takeover") CHECK(live(lane.policy, input));
        lane.policy.acquire(); lane.scope = "doc";
        if (std::string(kind) != "takeover") CHECK(!live(lane.policy, input));
        const bool releasing = std::string(kind) == "release" || std::string(kind) == "end";
        if (releasing) (void)lane.policy.release();
        const auto token = lane.store("doc", 1, entry<L>(std::string(kind) == "takeover" ? Tx::Takeover : std::string(kind) == "blur" ? Tx::Blur : Tx::Consumer, releasing), 100, 1500);
        CHECK(lane.tx[1]->cleanup && lane.tx[1]->deadlineMs == 1600);
        const std::string event = interrupt, delivery = receipt;
        if (event == "live-move") { input.action = input.Move; (void)live(lane.policy, input); }
        if (event == "live-down") { input.action = input.Down; (void)live(lane.policy, input); }
        if (event == "live-up") {
          input.action = input.Up; input.heldAfter = 0; bool neutral = false; (void)live(lane.policy, input, &neutral);
          if (neutral && !lane.policy.gated()) lane.scope.clear();
        }
        if (event == "hash" || event == "navigation" || event == "caller-abort") lane.abandon("doc");
        if (event == "core-lane-loss") lane.convertLost();
        if (delivery == "on-time") {
          const int slot = lane.slotOf("doc", token);
          if (slot >= 0) lane.finish(slot, event == "core-lane-loss" ? End::Released : End::Confirmed);
          // Verified Pause/blur still owns its ongoing replay. The table then performs normal Stop;
          // unlike failure, verified Stop retains its ordinary physical-neutral barrier.
          if (lane.lastError.empty()) {
            lane.abandon("doc", true); input.action = input.Up; input.heldAfter = 0; (void)live(lane.policy, input);
          }
        } else {
          CHECK(!lane.expire("doc", token, 1599)); (void)lane.expire("doc", token, 1600);
          CHECK(lane.lastError == "cleanup-unverified"); CHECK(diagnostics == 1);
        }
        CHECK(!lane.policy.gated()); CHECK(!lane.tx[0] && !lane.tx[1]); CHECK(disarmed == 1);
        if (delivery == "late") { const int slot = lane.slotOf("doc", token); if (slot >= 0) lane.finish(slot, End::Confirmed); }
        CHECK(!lane.expire("doc", token, 2000)); CHECK(disarmed == 1);
        // NO neutral up first on the unverified paths: the next fresh press must work unconditionally.
        input.action = input.Down; input.heldAfter = 1; CHECK(live(lane.policy, input));
        input.action = input.Up; input.heldAfter = 0; CHECK(live(lane.policy, input));
        ++rows;
      }
  CHECK(rows == 189); std::printf("%s cleanup fail-open matrix: %d rows passed\n", name, rows);
}
void terminalWithoutTransaction() {
  Lane mouse{"mouse", 0, 256}; recordedinput::Lane<recordedinput::hands::Policy, recordedinput::hands::Plan> hands{"hands", 1, 256};
  int terminal = 0;
  hands.unverifiedEnd = [&] { ++terminal; mouse.convertLost(); };
  hands.policy.acquire(); hands.scope = "doc"; mouse.policy.acquire(); mouse.scope = "doc";
  const auto token = mouse.store("doc", 1, entry(Tx::Blur), 100, 5000);
  hands.finish(-1); // real focus-loss shape: owned hand, no outstanding hand transaction
  CHECK(terminal == 1); CHECK(!hands.policy.gated());
  CHECK(mouse.tx[1] && mouse.tx[1]->kind == Tx::Lost && mouse.tx[1]->token == token && mouse.tx[1]->deadlineMs == 5100);
  hands.finish(-1); CHECK(terminal == 1); // an already-ended kind cannot re-end its sibling
  CHECK(mouse.finish(1, End::Released)); CHECK(!mouse.policy.gated());
}
void mixedCleanupMatrix() {
  int rows = 0;
  for (const auto* ending : {"pause", "blur", "release", "takeover", "seek", "range", "end"})
    for (const auto* interrupt : {"none", "live-move", "live-up", "live-down", "focus-loss", "hash", "navigation", "core-lane-loss", "caller-abort"})
      for (const auto* receipt : {"on-time", "late", "never"})
        for (const auto* withheld : {"neither", "mouse", "hands", "both"})
          for (int endingKind = 0; endingKind < 2; ++endingKind) {
            Lane mouse{"mouse", 0, 256}; recordedinput::Lane<recordedinput::hands::Policy, recordedinput::hands::Plan> hands{"hands", 1, 256};
            const std::string action = ending, event = interrupt, delivery = receipt, fault = withheld;
            const bool global = event == "hash" || event == "navigation" || event == "core-lane-loss" || event == "caller-abort";
            const auto init = [&](auto& lane) {
              using L = std::remove_reference_t<decltype(lane)>;
              lane.policy.acquire(); lane.scope = "doc";
              const bool releasing = action == "release" || action == "end";
              if (releasing) (void)lane.policy.release();
              auto tx = entry<L>(action == "takeover" ? Tx::Takeover : action == "blur" ? Tx::Blur : Tx::Consumer, releasing);
              tx.op = 1; tx.deferred = {{"action", action}};
              lane.store("doc", 1, std::move(tx), 100 + 100 * lane.index, 1500);
            };
            init(mouse); init(hands); // BOTH kinds are active before either ending can settle.
            const auto one = [&](auto& lane) {
              using L = std::remove_reference_t<decltype(lane)>; using E = typename L::End;
              const bool releasing = action == "release" || action == "end";
              const auto token = lane.tx[1]->token;
              CHECK(lane.tx[1]->deferred.at("action") == action); // the named model ending really started
              const auto due = lane.tx[1]->deadlineMs;
              const bool delayed = fault == "both" || fault == lane.name;
              if (event.starts_with("live-") || event == "focus-loss") {
                // Unrelated kind activity cannot replace or restart this cleanup.
                CHECK(lane.slotOf("doc", token) == 1); CHECK(lane.tx[1]->deadlineMs == due);
              }
              if (global && delivery != "on-time") lane.abandon("doc");
              else if (delayed && delivery != "on-time") {
                CHECK(!lane.expire("doc", token, due - 1)); CHECK(lane.expire("doc", token, due));
              } else CHECK(lane.finish(1, E::Confirmed));
              const bool unverified = delivery != "on-time" && (global || delayed);
              CHECK(!lane.tx[0] && !lane.tx[1]);
              if (unverified) {
                CHECK(!lane.policy.gated() && !lane.policy.awaitingResync()); CHECK(lane.lastError == "cleanup-unverified");
                recordedinput::mouse::LiveInput input; input.action = input.Down; input.heldAfter = 1; CHECK(live(lane.policy, input));
                input.action = input.Up; input.heldAfter = 0; CHECK(live(lane.policy, input));
              } else if (!releasing) {
                CHECK(lane.policy.gated()); // this kind completed without losing healthy replay ownership
                const auto data = lane.store("doc", 0, entry<L>(Tx::Consumer));
                CHECK(lane.slotOf("doc", data) == 0); CHECK(lane.finish(0, E::Confirmed));
              }
              if (delivery == "late") CHECK(lane.slotOf("doc", token) == -1);
              CHECK(!lane.expire("doc", token, due + 1000));
              lane.abandon("doc", true);
            };
            // Opposite completion orders prove neither original deadline belongs to the aggregate.
            if (endingKind == 0) {
              one(mouse); CHECK(hands.tx[1] && hands.tx[1]->deadlineMs == 1700); one(hands);
            } else {
              one(hands); CHECK(mouse.tx[1] && mouse.tx[1]->deadlineMs == 1600); one(mouse);
            }
            CHECK(!mouse.tx[0] && !mouse.tx[1] && !hands.tx[0] && !hands.tx[1]); ++rows;
          }
  CHECK(rows == 1512); std::printf("mixed cleanup/interrupt/receipt/failing-kind matrix: %d rows passed\n", rows);
}
void endings() {
  for (const auto* reason : {"confirm", "failure", "cancel", "expiry", "lane-loss", "focus-loss", "abandon", "document-replacement", "slot-replacement"}) {
    Lane lane{"mouse", 0, 256}; int count = 0;
    lane.disarm = [&](const std::string& id, uint64_t token) { CHECK(id == "doc" && token == 1); ++count; };
    lane.policy.acquire(); lane.scope = "doc"; lane.store("doc", 1, entry(Tx::Consumer, true), 10, 5000); lane.scope.clear();
    const std::string end = reason;
    if (end == "expiry") CHECK(lane.expire("doc", 1, 5010));
    else if (end == "lane-loss") { lane.convertLost(); CHECK(lane.expire("doc", 1, 5010)); }
    else if (end == "abandon" || end == "document-replacement") lane.abandon("doc");
    else if (end == "slot-replacement") { lane.store("replacement", 1, entry(Tx::Takeover)); lane.disarm = {}; lane.finish(1); }
    else CHECK(lane.finish(1, end == "confirm" ? End::Released : End::Unverified));
    CHECK(count == 1); CHECK(!lane.finish(1)); CHECK(!lane.takeNative("doc", 1)); CHECK(count == 1); CHECK(!lane.policy.gated());
  }
  Lane data{"mouse", 0, 256}; auto e = entry(Tx::Consumer); e.cleanup = true;
  data.policy.acquire(); data.scope = "doc"; data.store("doc", 0, std::move(e), 100, 5000);
  data.convertLost(0); CHECK(data.expire("doc", 1, 5100)); CHECK(!data.policy.gated() && !data.policy.awaitingResync());
  // Late confirmation/expiry must not release a NEW replay's gate.
  const auto fresh = data.store("new-doc", 1, entry(Tx::Takeover), 6000, 5000); data.policy.acquire(); data.scope = "new-doc";
  CHECK(!data.expire("doc", 1, 20000)); CHECK(data.policy.gated()); CHECK(data.slotOf("new-doc", fresh) == 1);
}
}
int main() {
  slotsAndKinds(); cleanupMatrix<Lane>("mouse");
  cleanupMatrix<recordedinput::Lane<recordedinput::hands::Policy, recordedinput::hands::Plan>>("hands"); mixedCleanupMatrix(); terminalWithoutTransaction(); endings();
  std::printf("recorded per-kind lane: %s\n", failures ? "FAILED" : "passed");
  return failures ? 1 : 0;
}
