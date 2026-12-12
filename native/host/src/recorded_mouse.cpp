#include "recorded_mouse.h"
#include <cmath>
#include <stdexcept>

namespace recordedinput {
namespace mouse {
namespace {
// Cleanup activation, plus the chorded pointermove/mousemove a cleanup up produces: live mouse is gated while a
// cancellation or takeover plan is armed, so such moves are cleanup artifacts, never app input.
const std::vector<std::string> kCleanup = {"pointerup", "mouseup", "click", "auxclick", "dblclick", "contextmenu", "drop", "dragend", "pointermove", "mousemove"};
[[noreturn]] void refuse(const char* code) { throw std::invalid_argument(code); }
bool finite(const Json& v) { return v.is_number() && std::isfinite(v.get<double>()); }
int coordinate(double normalized, int size) {
  if (size <= 0 || size > 100000) refuse("mapping-unavailable");
  const double value = std::round(normalized * size);
  if (!std::isfinite(value) || std::fabs(value) > 1000000) refuse("mapping-overflow");
  return static_cast<int>(value);
}
double wheel(const Json& v) {
  if (!finite(v)) refuse("invalid-input");
  const double value = v.get<double>();
  if (std::fabs(value) > 1000000) refuse("input-bound");
  return value;
}
constexpr uint32_t kExtraButtons = 8 | 16; // back, forward: beyond CEF's three button flags
bool integral(double v) { return std::floor(v) == v; }
} // namespace

Json Plan::guard(uint64_t token) const {
  Json expectations = Json::array();
  for (const auto& e : expect) expectations.push_back(e);
  return {{"token", token}, {"expect", expectations}, {"suppress", suppress}};
}
uint32_t Policy::modifierFlags(const Json& m) {
  if (!m.is_object() || m.size() != 6) refuse("invalid-input");
  for (const char* k : {"shift", "ctrl", "alt", "meta", "capsLock", "numLock"}) if (!m.contains(k) || !m.at(k).is_boolean()) refuse("invalid-input");
  if (m.at("numLock").get<bool>()) refuse("unrepresentable-modifiers");
  uint32_t flags = 0;
  if (m.at("shift").get<bool>()) flags |= kShift;
  if (m.at("ctrl").get<bool>()) flags |= kControl;
  if (m.at("alt").get<bool>()) flags |= kAlt;
  if (m.at("meta").get<bool>()) flags |= kCommand;
  if (m.at("capsLock").get<bool>()) flags |= kCapsLock;
  return flags;
}
uint32_t Policy::buttonFlags(uint32_t buttons) {
  return (buttons & 1 ? kLeft : 0) | (buttons & 4 ? kMiddle : 0) | (buttons & 2 ? kRight : 0);
}
uint64_t Policy::acquire() {
  if (gated_) refuse("source-busy");
  gated_ = true; awaiting_ = false; held_ = 0; hasLast_ = false; lastFlags_ = lastButtons_ = 0;
  // A live down muted from here on must not later release into the app as an orphan up.
  mutedDown_ = liveDown_;
  return ++generation_;
}
Plan Policy::action(const Json& recorded, const Json& effect, int viewWidth, int viewHeight) {
  if (!gated_) refuse("source-unavailable");
  if (!recorded.is_object() || !effect.is_object() || recorded.value("type", "") != "pointer") refuse("invalid-input");
  const std::string action = recorded.value("action", "");
  for (const char* k : {"action", "button", "x", "y", "wheelX", "wheelY", "pointerId"})
    if (!effect.contains(k) || effect.at(k) != recorded.at(k)) refuse("mouse-effect-mismatch");
  auto count = [](const Json& v) { return v.is_number_integer() && v.get<int64_t>() >= 0 && v.get<int64_t>() <= 31; };
  if (!effect.contains("buttons") || !count(effect.at("buttons")) || !count(recorded.at("buttons"))) refuse("invalid-input");
  const uint32_t buttons = effect.at("buttons").get<uint32_t>(), recordedButtons = recorded.at("buttons").get<uint32_t>();
  if (buttons & ~recordedButtons || buttons > 31) refuse("mouse-effect-mismatch");
  const uint32_t mods = modifierFlags(effect.at("modifiers")), recordedMods = modifierFlags(recorded.at("modifiers"));
  if (mods & ~recordedMods) refuse("mouse-effect-mismatch");
  if (recorded.value("mode", "") != "absolute" || recorded.at("wheelZ") != 0) refuse("unsupported-mode");
  if (!finite(recorded.at("x")) || !finite(recorded.at("y"))) refuse("invalid-input");
  const double nx = recorded.at("x").get<double>(), ny = recorded.at("y").get<double>();
  NativeEvent e; e.x = coordinate(nx, viewWidth); e.y = coordinate(ny, viewHeight);
  const bool inside = nx >= 0 && nx < 1 && ny >= 0 && ny < 1;
  Plan plan;
  const uint32_t before = held_;
  auto push = [&](NativeEvent::Type type, std::vector<std::string> expect) {
    e.type = type; e.buttons = held_; e.flags = mods | buttonFlags(held_);
    // Any back/forward state in this transition, or a fractional wheel, needs the five-button route.
    e.devtools = ((before | held_) & kExtraButtons) || e.button >= 3 || (type == NativeEvent::Wheel && (!integral(e.dx) || !integral(e.dy)));
    // The DevTools `modifiers` field has no CapsLock bit: refuse instead of silently dropping it (state unchanged).
    if (e.devtools && (mods & kCapsLock)) { held_ = before; refuse("unrepresentable-modifiers"); }
    plan.events.push_back(e); plan.expect.push_back(std::move(expect));
    lastX_ = e.x; lastY_ = e.y; lastFlags_ = e.flags; lastButtons_ = e.buttons; hasLast_ = true;
  };
  if (action == "move") {
    // Off-surface hover with nothing held reaches no app target. Only a move with the same point AND the
    // same effective modifiers and buttons is a no-op; a changed modifier is a recorded transition.
    if (!inside && !held_) { hasLast_ = false; return plan; }
    if (hasLast_ && lastX_ == e.x && lastY_ == e.y && lastFlags_ == (mods | buttonFlags(held_)) && lastButtons_ == held_) return plan;
    push(NativeEvent::Move, {"pointermove", "mousemove"});
  } else if (action == "down" || action == "up") {
    const int button = effect.at("button").get<int>();
    if (button < 0 || button > 4) refuse("invalid-input");
    const uint32_t bit = kButtonBits[button];
    e.button = button;
    if (action == "down") {
      if (held_ & bit) refuse("mouse-state-conflict");
      if (!(buttons & bit)) refuse("mouse-effect-mismatch");
      held_ |= bit; push(NativeEvent::Down, {"pointerdown", "pointermove", "mousedown"});
    } else {
      if (!(held_ & bit)) return plan; // already neutralized (e.g. focus loss): state-only
      held_ &= ~bit; push(NativeEvent::Up, {"pointerup", "pointermove", "mouseup"});
    }
  } else if (action == "wheel") {
    e.dx = wheel(effect.at("wheelX")); e.dy = wheel(effect.at("wheelY"));
    if (!e.dx && !e.dy) return plan;
    push(NativeEvent::Wheel, {"wheel"});
  } else refuse("invalid-input");
  return plan;
}
Plan Policy::cancel() {
  Plan plan;
  if (!held_) { hasLast_ = false; return plan; }
  plan.suppress = kCleanup;
  for (int button = 0; button < 5; ++button) {
    const uint32_t bit = kButtonBits[button]; if (!(held_ & bit)) continue;
    held_ &= ~bit;
    NativeEvent e; e.type = NativeEvent::Up; e.button = button; e.x = lastX_; e.y = lastY_; e.buttons = held_; e.flags = buttonFlags(held_);
    e.devtools = ((held_ | bit) & kExtraButtons) != 0;
    plan.events.push_back(e); plan.expect.push_back({"pointerup", "pointermove", "mouseup"});
  }
  NativeEvent lost; lost.type = NativeEvent::CaptureLost; plan.events.push_back(lost); plan.expect.push_back({});
  hasLast_ = false; ++generation_;
  return plan;
}
Plan Policy::takeover() {
  Plan plan;
  if (!gated_ || !liveDelivered_) return plan;
  plan.suppress = kCleanup;
  uint32_t held = liveDelivered_; liveDelivered_ = 0;
  for (int button = 0; button < 5; ++button) {
    const uint32_t bit = kButtonBits[button]; if (!(held & bit)) continue;
    held &= ~bit;
    NativeEvent e; e.type = NativeEvent::Up; e.button = button; e.x = liveX_; e.y = liveY_; e.buttons = held; e.flags = buttonFlags(held);
    e.devtools = ((held | bit) & kExtraButtons) != 0;
    plan.events.push_back(e); plan.expect.push_back({"pointerup", "pointermove", "mouseup"});
  }
  NativeEvent lost; lost.type = NativeEvent::CaptureLost; plan.events.push_back(lost); plan.expect.push_back({});
  return plan;
}
ReleaseResult Policy::release() {
  ReleaseResult result;
  if (!gated_) { result.resynced = !liveDown_; awaiting_ = !result.resynced && awaiting_; return result; }
  result.cancel = cancel();
  gated_ = false; ++generation_;
  // Physically held live controls stay muted until neutral; release never re-presses them.
  result.resynced = !liveDown_; awaiting_ = !result.resynced; mutedDown_ = liveDown_;
  return result;
}
void Policy::failOpen() {
  // The app may still hold an unverified replay press. Never pretend to release it, but never
  // suppress the owner's next real down/up either. Broker cleanup remains explicitly unverified.
  gated_ = awaiting_ = mutedDown_ = hasLast_ = false;
  held_ = lastFlags_ = lastButtons_ = liveDelivered_ = 0;
  ++generation_;
}
bool Policy::live(const LiveInput& in, bool* becameNeutral) {
  if (becameNeutral) *becameNeutral = false;
  const bool down = in.action == LiveInput::Down, up = in.action == LiveInput::Up, neutral = up && !(in.heldAfter & 31);
  const uint32_t bit = (down || up) && in.button >= 0 && in.button <= 4 ? kButtonBits[in.button] : 0;
  const bool wasMuted = mutedDown_;
  if (down) { liveDown_ = true; if (gated_) mutedDown_ = true; }
  if (neutral) {
    liveDown_ = false; mutedDown_ = false;
    if (awaiting_) { awaiting_ = false; if (becameNeutral) *becameNeutral = true; }
  }
  bool deliver = true;
  if (gated_) deliver = false;
  // An up whose down was muted is not delivered; it only supplies neutral evidence.
  else if (up && wasMuted) deliver = false;
  else if (!down && !up && mutedDown_) deliver = false;
  // Only what actually reached the app is the app's live hold, cancelled if replay takes over.
  if (deliver) { liveX_ = in.x; liveY_ = in.y; if (down) liveDelivered_ |= bit; }
  if (up) liveDelivered_ &= ~bit;
  if (neutral) liveDelivered_ = 0;
  return deliver;
}
} // namespace mouse
} // namespace recordedinput
