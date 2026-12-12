#pragma once
// Managed Desktop keyboard replay policy. CEF-free: it decides WHICH native key and IME input a leased replay may
// deliver, never sends it. The CEF sink and private document guard live in the recorded-input bridge.
// No OS hooks, OS key polling (GetKeyState is never read for replay), OS input injection or clipboard access.
#include <cstdint>
#include <map>
#include <set>
#include <string>
#include <vector>
#include "json_util.h"

namespace recordedinput {
namespace keyboard {
using Json = nlohmann::json;
// CEF cef_event_flags_t values, repeated so this policy builds without CEF (checked in the bridge).
enum Flag : uint32_t { kCapsLock = 1u << 0, kShift = 1u << 1, kControl = 1u << 2, kAlt = 1u << 3, kCommand = 1u << 7,
  kKeyPad = 1u << 9, kIsLeft = 1u << 10, kIsRight = 1u << 11, kIsRepeat = 1u << 13 };
// DOM-side modifier bits as the guard reports them: shift 1, ctrl 2, alt 4, meta 8, CapsLock 16.
enum Dom : uint32_t { kDomShift = 1, kDomCtrl = 2, kDomAlt = 4, kDomMeta = 8, kDomCaps = 16 };
constexpr int kProcessKey = 0xE5; // VK_PROCESSKEY: a key the IME consumed during composition (no editing default)
constexpr size_t kHeldKeys = 256, kCharUnits = 32;

/** One US physical key: Windows set-1 scan code (0xE0xx when extended) and virtual-key code. */
struct KeyCode { int scan = 0, vk = 0; bool modifier = false; uint32_t domBit = 0; };
/** The bounded static table; nullptr for a code outside it. */
const KeyCode* lookup(const std::string& code);
/** Every code of the table, in a stable order (the recorder normalizer and the runtime keep the same list). */
const std::vector<std::string>& codes();

struct NativeEvent {
  enum Type { KeyDown, KeyUp, Char, ImeSet, ImeCommit, ImeCancel } type = KeyDown;
  int vk = 0, scan = 0;      // windows_key_code (the UTF-16 unit for Char) and native_key_code
  uint32_t flags = 0;        // CEF event flags
  bool system = false;       // is_system_key (Alt without Ctrl, F10)
  std::wstring text;         // ImeSet/ImeCommit text
  // Expected trusted DOM facts of a key event, compared with the guard's receipt (data plans only).
  std::string code, key; int location = 0; bool repeat = false, checkKey = false; uint32_t mods = 0;
};
/** Live presenter keyboard input (app window only): one Win32 key message. */
struct LiveKey {
  enum Action { Down, Up, Char } action = Down;
  int vk = 0, scan = 0; // scan includes 0xE000 when extended
};
enum class LiveIme { Compose, Commit, Cancel };
/** One bounded native transaction. `expect[i]` lists the trusted DOM types proving event i dispatched. */
struct Plan {
  std::vector<NativeEvent> events;
  std::vector<std::vector<std::string>> expect;
  std::vector<bool> editable;        // event i needs a focused editable target (IME calls)
  std::vector<std::string> suppress; // cleanup effects stopped until the receipt (cancellation only)
  bool empty() const { return events.empty(); }
  Json guard(uint64_t token) const;  // arming packet for the private renderer guard
  /** Compare the guard's observed key facts with this data plan. Empty: consistent; otherwise a refusal code. */
  std::string verify(const Json& facts) const;
};
struct ReleaseResult { Plan cancel; bool resynced = false; };

/**
 * Leased keyboard ownership for one managed Desktop document. Data and cancellation are the only associations; each
 * has at most one outstanding native transaction (bounded, no queue).
 */
class Policy {
 public:
  bool gated() const { return gated_; }
  uint64_t generation() const { return generation_; }
  size_t held() const { return held_.size(); }
  bool composing() const { return composing_; }
  /** Synchronous gate before adoption is forwarded. Fences prequeued live input by generation. */
  uint64_t acquire();
  /**
   * Validate a renderer effect against the exact forwarded recorded record (an effect may only drop modifiers) and plan
   * the native input. Throws std::invalid_argument with a refusal code.
   */
  Plan action(const Json& recorded, const Json& effect);
  /** The guard reported the last delivered keydown default-prevented: its CHAR is suppressed, as the browser would. */
  void keyPrevented();
  /** Neutralize replay-owned composition, keys and modifiers without activation. */
  Plan cancel();
  /** After acquire(): neutralize live keys and a live composition the app already received. Their physical ups stay muted. */
  Plan takeover();
  /** End ownership; new live generation. Resynced only when no live key is held and no live composition is open. */
  ReleaseResult release();
  /** Live presenter key. False: muted (still tracked). `neutral` is set when awaiting resync ends. */
  bool live(const LiveKey& input, bool* becameNeutral = nullptr);
  bool liveIme(LiveIme input, bool* becameNeutral = nullptr);
  /** The app window lost OS focus: its held keys' ups and composition end go elsewhere, so live state is neutral. */
  void liveFocusLost(bool* becameNeutral = nullptr);
  bool awaitingResync() const { return awaiting_; }
  size_t liveHeld() const { return liveHeld_.size(); }
  // Pure helpers, exposed for focused tests.
  static uint32_t modifierFlags(const Json& modifiers);
  static uint32_t domBits(uint32_t flags);
  static std::wstring utf16(const std::string& utf8);
  /** The keypress a delivered keydown produces without a recorded text transaction: '\r' for Enter, a printable key, or empty. */
  static std::wstring keyChar(const std::string& code, const std::string& key, uint32_t flags);
 private:
  struct Held { std::string code; int vk = 0, scan = 0; uint32_t locationFlags = 0; uint32_t domBit = 0; };
  Plan releaseKeys(std::vector<Held> keys, uint32_t lockFlags, bool composition);
  void neutralLive(bool* becameNeutral);
  bool gated_ = false, awaiting_ = false, composing_ = false;
  uint64_t generation_ = 0;
  std::vector<Held> held_;
  uint32_t lockFlags_ = 0; // CapsLock as last delivered
  // The last delivered keydown: its CHAR is sent at most once.
  bool lastDown_ = false, charSent_ = false, prevented_ = false; Held lastKey_; std::string lastKeyValue_; uint32_t lastFlags_ = 0;
  // App-scoped live state (scan codes): held, delivered to the app, and muted while gated.
  std::set<int> liveHeld_, muted_; std::map<int, int> liveDelivered_;
  bool liveComposing_ = false, liveCompositionDelivered_ = false, mutedComposition_ = false, lastLiveDelivered_ = false;
};
} // namespace keyboard
} // namespace recordedinput
