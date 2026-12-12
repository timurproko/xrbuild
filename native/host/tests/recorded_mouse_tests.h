#pragma once
// CEF/device-free managed mouse replay policy. Native input planning only; no delivery evidence.
#include "../src/recorded_mouse.h"
#include <cstdio>
#include <stdexcept>
#include <string>

using recordedinput::mouse::Json;
using recordedinput::mouse::NativeEvent;
using recordedinput::mouse::Plan;
using recordedinput::mouse::Policy;
namespace flag = recordedinput::mouse;

namespace recorded_mouse_tests {
inline int failures = 0;
inline void expect(bool ok, const char* what) { if (!ok) { ++failures; std::printf("FAIL recorded-mouse: %s\n", what); } }
inline std::string refusal(auto&& fn) { try { fn(); } catch (const std::invalid_argument& e) { return e.what(); } return ""; }
inline Json mods(bool shift = false, bool ctrl = false) { return {{"shift", shift}, {"ctrl", ctrl}, {"alt", false}, {"meta", false}, {"capsLock", false}, {"numLock", false}}; }
inline Json pointer(const std::string& action, int button, uint32_t buttons, double x = .5, double y = .25) {
  return {{"type", "pointer"}, {"action", action}, {"pointerId", 1}, {"button", button}, {"buttons", buttons}, {"modifiers", mods()},
    {"x", x}, {"y", y}, {"width", 1920}, {"height", 1080}, {"scale", 1}, {"mapping", "app-surface/1"}, {"mode", "absolute"},
    {"wheelX", 0}, {"wheelY", 0}, {"wheelZ", 0}, {"wheelUnit", "pixel"}, {"captureGeneration", 0}};
}
inline Json effect(const Json& p) { Json e = p; return e; }
} // namespace recorded_mouse_tests

inline int testRecordedMouse() {
  using namespace recorded_mouse_tests;
  failures = 0;
  {
    Policy p;
    expect(refusal([&] { p.action(pointer("move", -1, 0), pointer("move", -1, 0), 640, 480); }) == "source-unavailable", "ungated action refuses");
    const auto g = p.acquire(); expect(p.gated() && g == p.generation(), "acquire gates and returns generation");
    expect(refusal([&] { p.acquire(); }) == "source-busy", "second acquire refuses");
    auto plan = p.action(pointer("move", -1, 0), pointer("move", -1, 0), 640, 480);
    expect(plan.events.size() == 1 && plan.events[0].type == NativeEvent::Move && plan.events[0].x == 320 && plan.events[0].y == 120, "current-view mapping");
    expect(p.action(pointer("move", -1, 0), pointer("move", -1, 0), 640, 480).empty(), "same point/state move is a no-op");
    expect(p.action(pointer("move", -1, 0, -.1, .5), pointer("move", -1, 0, -.1, .5), 640, 480).empty(), "off-surface hover is not delivered");
    expect(p.action(pointer("move", -1, 0, .5, .5), pointer("move", -1, 0, .5, .5), 1000, 500).events[0].x == 500, "resize maps to the new current view");
    expect(refusal([&] { p.action(pointer("move", -1, 0, .7), pointer("move", -1, 0, .7), 0, 480); }) == "mapping-unavailable", "missing surface refuses");
    expect(refusal([&] { p.action(pointer("move", -1, 0, 1e300), pointer("move", -1, 0, 1e300), 640, 480); }) == "mapping-overflow", "overflow refuses");
    // Five buttons, flags and modifiers; renderer effect may only drop recorded buttons/modifiers.
    uint32_t held = 0;
    for (int b = 0; b < 5; ++b) {
      held |= flag::kButtonBits[b];
      auto rec = pointer("down", b, held); rec["modifiers"] = mods(true, true);
      auto eff = rec; eff["modifiers"] = mods(true, false);
      const auto d = p.action(rec, eff, 640, 480);
      expect(d.events.size() == 1 && d.events[0].type == NativeEvent::Down && d.events[0].button == b && d.events[0].buttons == held, "down per button");
      expect((d.events[0].flags & flag::kShift) && !(d.events[0].flags & flag::kControl), "masked modifiers, never polled");
      expect(d.expect[0].size() == 3, "down receipt accepts pointerdown/chord pointermove/mousedown");
    }
    expect(p.held() == 31, "all five held");
    expect((Policy::buttonFlags(31) & (flag::kLeft | flag::kMiddle | flag::kRight)) == (flag::kLeft | flag::kMiddle | flag::kRight), "left/middle/right flags");
    expect(refusal([&] { p.action(pointer("down", 0, 31), pointer("down", 0, 31), 640, 480); }) == "mouse-state-conflict", "double down refuses");
    auto forged = pointer("up", 1, 27); forged["x"] = .9;
    expect(refusal([&] { p.action(pointer("up", 1, 27), forged, 640, 480); }) == "mouse-effect-mismatch", "effect cannot move the recorded point");
    auto extra = pointer("move", -1, 0); extra["buttons"] = 1;
    expect(refusal([&] { p.action(pointer("move", -1, 0, .3), [&] { auto e = pointer("move", -1, 0, .3); e["buttons"] = 1; return e; }(), 640, 480); }) == "mouse-effect-mismatch", "effect cannot add buttons");
    auto num = pointer("move", -1, 31, .2); num["modifiers"]["numLock"] = true;
    expect(refusal([&] { p.action(num, num, 640, 480); }) == "unrepresentable-modifiers", "NumLock is not represented");
    // Cancellation neutralizes every held button, suppresses cleanup activation, then drops capture.
    const auto gen = p.generation(); const auto c = p.cancel();
    expect(c.events.size() == 6 && c.events.back().type == NativeEvent::CaptureLost && p.held() == 0 && p.generation() > gen, "cancel releases five buttons then capture");
    bool clickSuppressed = false, upSuppressed = false, cancelVisible = true;
    for (const auto& s : c.suppress) { clickSuppressed |= s == "click" || s == "auxclick"; upSuppressed |= s == "pointerup"; cancelVisible &= s != "pointercancel" && s != "lostpointercapture"; }
    expect(clickSuppressed && upSuppressed && cancelVisible, "cleanup activation suppressed; cancellation stays observable");
    expect(c.guard(7).at("token") == 7 && c.guard(7).at("expect").size() == 6, "guard arming packet");
    expect(p.cancel().empty(), "neutral cancel has no native input");
    expect(p.action(pointer("up", 0, 0), pointer("up", 0, 0), 640, 480).empty(), "old up after cancel is state-only, never a click");
    const auto w = p.action([&] { auto e = pointer("wheel", -1, 0); e["wheelX"] = -3; e["wheelY"] = 120; return e; }(), [&] { auto e = pointer("wheel", -1, 0); e["wheelX"] = -3; e["wheelY"] = 120; return e; }(), 640, 480);
    expect(w.events.size() == 1 && w.events[0].dx == -3 && w.events[0].dy == 120 && w.expect[0][0] == "wheel", "signed pixel wheel");
    auto z = pointer("wheel", -1, 0); z["wheelZ"] = 1;
    expect(refusal([&] { p.action(z, z, 640, 480); }) == "unsupported-mode", "wheel Z refuses");
  }
  {
    // Live fencing: muted while gated, held-at-release cannot re-press, neutral evidence resyncs.
    Policy p;
    expect(p.live(false, false) && p.live(true, false) && p.live(false, true), "ungated live input flows");
    p.acquire();
    expect(!p.live(false, false) && !p.live(true, false), "gated live input is muted");
    auto down = pointer("down", 0, 1); p.action(down, down, 640, 480);
    const auto r = p.release();
    expect(!p.gated() && !r.resynced && p.awaitingResync() && r.cancel.events.size() == 2, "held live button: release cancels replay and awaits resync");
    expect(!p.live(false, false), "moves while the muted press is held stay muted");
    bool neutral = false;
    expect(!p.live(false, true, &neutral) && neutral && !p.awaitingResync(), "muted up is not delivered but supplies neutral evidence");
    expect(p.live(true, false) && p.live(false, true), "a fresh live down/up flows after resync");
    p.acquire(); const auto clean = p.release();
    expect(clean.resynced && clean.cancel.empty(), "neutral release resyncs immediately");
    expect(p.release().resynced, "idempotent release when not gated");
  }
  return failures;
}
