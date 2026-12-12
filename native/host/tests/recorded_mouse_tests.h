#pragma once
// CEF/device-free managed mouse replay policy. Native input planning only; no delivery evidence.
#include "../src/recorded_mouse.h"
#include <cstdio>
#include <stdexcept>
#include <string>

using recordedinput::mouse::Json;
using recordedinput::mouse::NativeEvent;
using recordedinput::mouse::LiveInput;
using recordedinput::mouse::kShift;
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
    const LiveInput mv{LiveInput::Move, 0, 0, 10, 20}, dn{LiveInput::Down, 0, 1, 10, 20}, upL{LiveInput::Up, 0, 0, 10, 20};
    Policy p;
    expect(p.live(mv) && p.live(dn) && p.live(upL), "ungated live input flows");
    p.acquire();
    expect(p.takeover().empty(), "no live hold at adoption: nothing to take over");
    expect(!p.live(mv) && !p.live(dn), "gated live input is muted");
    auto down = pointer("down", 0, 1); p.action(down, down, 640, 480);
    const auto r = p.release();
    expect(!p.gated() && !r.resynced && p.awaitingResync() && r.cancel.events.size() == 2, "held live button: release cancels replay and awaits resync");
    expect(!p.live(mv), "moves while the muted press is held stay muted");
    bool neutral = false;
    expect(!p.live(upL, &neutral) && neutral && !p.awaitingResync(), "muted up is not delivered but supplies neutral evidence");
    expect(p.live(dn) && p.live(upL), "a fresh live down/up flows after resync");
    p.acquire(); const auto clean = p.release();
    expect(clean.resynced && clean.cancel.empty(), "neutral release resyncs immediately");
    expect(p.release().resynced, "idempotent release when not gated");
  }
  {
    // A live press the app already received when replay is adopted is cancelled, never inherited.
    Policy p;
    p.live({LiveInput::Down, 0, 1, 33, 44}); p.live({LiveInput::Down, 2, 3, 35, 46});
    expect(p.liveDelivered() == 3, "delivered live buttons are tracked per button");
    p.acquire(); const auto take = p.takeover();
    expect(take.events.size() == 3 && take.events[0].type == NativeEvent::Up && take.events[0].button == 0 && take.events[1].button == 2
      && take.events[1].x == 35 && take.events[1].y == 46 && take.events[1].buttons == 0 && take.events.back().type == NativeEvent::CaptureLost
      && !take.suppress.empty() && p.held() == 0, "takeover releases each delivered live button at its live point, then capture");
    expect(p.takeover().empty() && p.liveDelivered() == 0, "takeover happens once");
    bool neutral = false;
    expect(!p.live({LiveInput::Up, 0, 2, 35, 46}) && !p.live({LiveInput::Up, 2, 0, 35, 46}, &neutral), "the physical ups stay muted");
    auto down = pointer("down", 0, 1);
    expect(p.action(down, down, 640, 480).events.size() == 1, "replay starts from its own neutral state");
    // A partial live up while another live button is still held is not neutral evidence.
    Policy q; q.live({LiveInput::Down, 0, 1}); q.live({LiveInput::Down, 2, 3}); q.acquire(); (void)q.takeover();
    const auto held = q.release();
    expect(!held.resynced && q.awaitingResync(), "held live buttons at release await resync");
    expect(!q.live({LiveInput::Up, 0, 2}, &neutral) && !neutral && q.awaitingResync(), "partial up is not neutral");
    expect(!q.live({LiveInput::Up, 2, 0}, &neutral) && neutral && !q.awaitingResync(), "the last up is neutral");
  }
  {
    // Back/forward state and fractional wheel deltas take the five-button DevTools route; nothing is rounded.
    Policy p; p.acquire();
    auto back = pointer("down", 3, 8);
    const auto b = p.action(back, back, 640, 480);
    expect(b.events.size() == 1 && b.events[0].devtools && b.events[0].buttons == 8, "back down");
    auto move = pointer("move", -1, 8, .3);
    const auto m = p.action(move, move, 640, 480);
    expect(m.events.size() == 1 && m.events[0].devtools && m.events[0].buttons == 8, "a move keeps back held");
    auto left = pointer("down", 0, 9, .3);
    const auto l = p.action(left, left, 640, 480);
    expect(l.events.size() == 1 && l.events[0].devtools && l.events[0].buttons == 9, "a left chord keeps back held");
    auto leftUp = pointer("up", 0, 8, .3);
    const auto lu = p.action(leftUp, leftUp, 640, 480);
    expect(lu.events.size() == 1 && lu.events[0].devtools && lu.events[0].buttons == 8, "left up leaves back held");
    auto backUp = pointer("up", 3, 0, .3);
    const auto bu = p.action(backUp, backUp, 640, 480);
    expect(bu.events.size() == 1 && bu.events[0].devtools && bu.events[0].buttons == 0, "back up ends the chord");
    auto plain = pointer("move", -1, 0, .4);
    expect(!p.action(plain, plain, 640, 480).events[0].devtools, "three-button state keeps the CEF route");
    auto frac = pointer("wheel", -1, 0, .4); frac["wheelY"] = 0.25;
    const auto f = p.action(frac, frac, 640, 480);
    expect(f.events.size() == 1 && f.events[0].devtools && f.events[0].dy == 0.25 && f.events[0].dx == 0, "fractional wheel is delivered, not rounded away");
    auto whole = pointer("wheel", -1, 0, .4); whole["wheelY"] = 120;
    expect(!p.action(whole, whole, 640, 480).events[0].devtools, "integral wheel keeps the CEF route");
    // Same point with changed modifiers is a recorded transition; same point and state is a no-op.
    auto a = pointer("move", -1, 0, .5), same = a, shift = a; shift["modifiers"]["shift"] = true;
    p.action(a, a, 640, 480);
    expect(p.action(same, same, 640, 480).empty(), "same point and state is a no-op");
    const auto s = p.action(shift, shift, 640, 480);
    expect(s.events.size() == 1 && (s.events[0].flags & kShift), "same point with Shift is delivered");
  }
  {
    // F2: the DevTools route cannot carry CapsLock: refuse, never drop it; the CEF route keeps it.
    Policy p; p.acquire();
    auto caps = [](Json e) { e["modifiers"]["capsLock"] = true; return e; };
    const auto left = caps(pointer("down", 0, 1));
    const auto l = p.action(left, left, 640, 480);
    expect(l.events.size() == 1 && !l.events[0].devtools && (l.events[0].flags & flag::kCapsLock), "CapsLock on the CEF route is carried");
    const auto chord = caps(pointer("down", 3, 9));
    expect(refusal([&] { p.action(chord, chord, 640, 480); }) == "unrepresentable-modifiers" && p.held() == 1, "CapsLock with back refuses and leaves state unchanged");
    const auto leftUp = caps(pointer("up", 0, 0)); p.action(leftUp, leftUp, 640, 480);
    auto frac = caps(pointer("wheel", -1, 0)); frac["wheelY"] = 0.5;
    expect(refusal([&] { p.action(frac, frac, 640, 480); }) == "unrepresentable-modifiers", "CapsLock with a fractional wheel refuses");
    auto whole = caps(pointer("wheel", -1, 0)); whole["wheelY"] = 120;
    expect(!p.action(whole, whole, 640, 480).events[0].devtools, "CapsLock with an integral wheel keeps the CEF route");
    const auto back = pointer("down", 3, 8); p.action(back, back, 640, 480);
    const auto mv = caps(pointer("move", -1, 8, .7));
    expect(refusal([&] { p.action(mv, mv, 640, 480); }) == "unrepresentable-modifiers", "CapsLock on a move while back is held refuses");
  }
  {
    // F3: an armed cancellation or takeover suppresses the chorded cleanup move before app listeners.
    Policy p; p.acquire();
    const auto back = pointer("down", 3, 8), left = pointer("down", 0, 9);
    p.action(back, back, 640, 480); p.action(left, left, 640, 480);
    const auto c = p.cancel();
    bool moves = false; for (const auto& s : c.suppress) moves |= s == "pointermove";
    bool mouseMoves = false; for (const auto& s : c.suppress) mouseMoves |= s == "mousemove";
    expect(moves && mouseMoves && c.expect[0].size() == 3, "cancel suppresses cleanup moves; the expect list is unchanged");
    Policy q; q.live({LiveInput::Down, 0, 1, 5, 5}); q.acquire(); const auto take = q.takeover();
    bool takeMoves = false; for (const auto& s : take.suppress) takeMoves |= s == "pointermove";
    expect(takeMoves, "takeover suppresses cleanup moves");
    auto data = pointer("move", -1, 0, .1); expect(q.action(data, data, 640, 480).suppress.empty(), "ordinary replay moves are never suppressed");
  }
  {
    // F1: an abandoned takeover releases the gate; live input stays muted until neutral evidence.
    Policy p; p.live({LiveInput::Down, 0, 1, 5, 5}); p.acquire(); (void)p.takeover();
    const auto r = p.release();
    expect(!p.gated() && !r.resynced && p.awaitingResync() && r.cancel.empty(), "abandoned takeover frees the gate and awaits resync");
    expect(!p.live({LiveInput::Move, 0, 1, 6, 6}), "live input stays muted until neutral");
    expect(p.acquire() > 0, "a later adoption is not source-busy");
  }
  return failures;
}
