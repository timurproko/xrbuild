#pragma once
// Managed Desktop mouse replay policy. CEF-free: it decides WHICH native input a leased replay may
// deliver, never sends it. The CEF sink and private document guard live in the recorded-input bridge.
// No OS hooks, cursor warping, window activation or global key/mouse polling.
#include <cstdint>
#include <string>
#include <vector>
#include "json_util.h"

namespace recordedinput {
namespace mouse {
using Json = nlohmann::json;
// CEF cef_event_flags_t values, repeated so this policy builds without CEF (checked in the bridge).
enum Flag : uint32_t { kCapsLock = 1u << 0, kShift = 1u << 1, kControl = 1u << 2, kAlt = 1u << 3,
  kLeft = 1u << 4, kMiddle = 1u << 5, kRight = 1u << 6, kCommand = 1u << 7 };
// Browser `buttons` bit per `button` index: left, middle, right, back, forward.
constexpr uint32_t kButtonBits[5] = {1, 4, 2, 8, 16};

struct NativeEvent {
  enum Type { Move, Down, Up, Wheel, CaptureLost } type = Move;
  int button = -1;   // 0..4 for Down/Up
  int x = 0, y = 0;  // view (DIP) coordinates of the current app surface
  uint32_t flags = 0; // CEF event flags: modifiers plus held left/middle/right
  uint32_t buttons = 0; // browser `buttons` after this event (back/forward need DevTools)
  double dx = 0, dy = 0; // signed pixel wheel deltas, DOM convention, never rounded
  bool leave = false;
  // Route through the DevTools input dispatcher: it carries all five `buttons` bits and fractional
  // wheel deltas, which CEF's three-button flags and integer wheel cannot represent.
  bool devtools = false;
};
/** Live presenter mouse input (app window only): page coordinates and held buttons after the event. */
struct LiveInput {
  enum Action { Move, Down, Up, Wheel } action = Move;
  int button = 0;            // 0..4 for Down/Up
  uint32_t heldAfter = 0;    // browser `buttons` bits still held after this event
  int x = 0, y = 0;
};
/** One bounded native transaction. `expect[i]` lists the trusted DOM types proving event i dispatched. */
struct Plan {
  std::vector<NativeEvent> events;
  std::vector<std::vector<std::string>> expect;
  std::vector<std::string> suppress; // cleanup activation suppressed until the receipt (cancellation only)
  bool empty() const { return events.empty(); }
  Json guard(uint64_t token) const; // arming packet for the private renderer guard
};
struct ReleaseResult { Plan cancel; bool resynced = false; };

/**
 * Leased mouse ownership for one managed Desktop document. Data and cancellation are the only
 * associations; each has at most one outstanding native transaction (bounded, no queue).
 */
class Policy {
 public:
  bool gated() const { return gated_; }
  uint64_t generation() const { return generation_; }
  uint32_t held() const { return held_; }
  /** Synchronous gate before adoption is forwarded. Fences prequeued live input by generation. */
  uint64_t acquire();
  /**
   * Validate a renderer effect against the exact forwarded recorded event (effect may only drop
   * buttons/modifiers), map to the current view and plan the native input. Throws std::invalid_argument.
   */
  Plan action(const Json& recorded, const Json& effect, int viewWidth, int viewHeight);
  /** Neutralize replay-owned buttons and capture without activation. */
  Plan cancel();
  /**
   * After acquire(): neutralize live buttons the app already received (a press held when replay is
   * adopted) without activation. Physical ups stay muted until neutral; replay never inherits them.
   */
  Plan takeover();
  /** End ownership; new live generation. Resynced only when app-scoped live state is known neutral. */
  ReleaseResult release();
  /** Unverified cleanup is fail-open for the owner's live input; no synthetic release or resync claim. */
  void failOpen();
  /** Live presenter input. False: muted (still tracked). Returns true for `neutral` when awaiting resync. */
  bool live(const LiveInput& input, bool* becameNeutral = nullptr);
  bool awaitingResync() const { return awaiting_; }
  bool liveHeld() const { return liveDown_; }
  uint32_t liveDelivered() const { return liveDelivered_; }
  // Pure helpers, exposed for focused tests.
  static uint32_t modifierFlags(const Json& modifiers);
  static uint32_t buttonFlags(uint32_t buttons);
 private:
  bool gated_ = false, awaiting_ = false, liveDown_ = false, mutedDown_ = false, hasLast_ = false;
  uint64_t generation_ = 0;
  uint32_t held_ = 0, lastFlags_ = 0, lastButtons_ = 0, liveDelivered_ = 0;
  int lastX_ = 0, lastY_ = 0, liveX_ = 0, liveY_ = 0;
};
} // namespace mouse
} // namespace recordedinput
