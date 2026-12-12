#pragma once
// CEF/device-free managed keyboard replay policy. Native input planning only; no delivery evidence.
#include "../src/recorded_keyboard.h"
#include <cstdio>
#include <stdexcept>
#include <string>

namespace recorded_keyboard_tests {
using recordedinput::keyboard::Json;
using recordedinput::keyboard::NativeEvent;
using recordedinput::keyboard::LiveKey;
using recordedinput::keyboard::LiveIme;
using recordedinput::keyboard::Plan;
using recordedinput::keyboard::Policy;
namespace kb = recordedinput::keyboard;
inline int failures = 0;
// Explicit UTF-16 units: the source stays ASCII, independent of compiler character-set options.
inline std::wstring units(std::initializer_list<int> list) { std::wstring s; for (int u : list) s.push_back(static_cast<wchar_t>(u)); return s; }
inline void expect(bool ok, const char* what) { if (!ok) { ++failures; std::printf("FAIL recorded-keyboard: %s\n", what); } }
inline std::string refusal(auto&& fn) { try { fn(); } catch (const std::invalid_argument& e) { return e.what(); } return ""; }
inline Json mods(bool shift = false, bool ctrl = false, bool alt = false, bool meta = false, bool caps = false, bool num = false) {
  return {{"shift", shift}, {"ctrl", ctrl}, {"alt", alt}, {"meta", meta}, {"capsLock", caps}, {"numLock", num}};
}
inline Json key(const std::string& action, const std::string& code, const std::string& k, Json m = mods(), int location = 0, bool repeat = false) {
  return {{"type", "key"}, {"action", action}, {"code", code}, {"key", k}, {"location", location}, {"repeat", repeat}, {"modifiers", m}, {"transactionId", nullptr}, {"route", "key"}};
}
inline Json keyEffect(const Json& r, Json m) { Json e = r; e.erase("type"); e.erase("transactionId"); e.erase("route"); e["type"] = "key"; e["modifiers"] = m; return e; }
inline Json keyEffect(const Json& r) { return keyEffect(r, r.at("modifiers")); }
inline Json text(const std::string& phase, const std::string& t, const std::string& inputType, const std::string& route = "key", Json composition = nullptr, int id = 1) {
  return {{"type", "text"}, {"phase", phase}, {"transactionId", id}, {"text", t}, {"inputType", inputType}, {"compositionId", composition}, {"route", route}};
}
inline Json charEffect(const std::string& t) { return {{"type", "char"}, {"text", t}}; }
inline Json ime(const std::string& action, const std::string& t = "") { return {{"type", "ime"}, {"action", action}, {"text", t}}; }
inline Json fact(const std::string& type, const std::string& code, const std::string& k, int location = 0, int repeat = 0, uint32_t m = 0) { return Json::array({type, code, k, location, repeat, m, 0}); }
} // namespace recorded_keyboard_tests

inline int testRecordedKeyboard() {
  using namespace recorded_keyboard_tests;
  failures = 0;
  {
    // The bounded scan-code table: one entry per admitted code, with set-1 scan codes and extended prefixes.
    expect(kb::codes().size() == 113, "the admitted code list has 113 US physical codes");
    expect(kb::lookup("KeyA")->scan == 0x1E && kb::lookup("KeyA")->vk == 'A', "KeyA");
    expect(kb::lookup("Digit0")->scan == 0x0B && kb::lookup("Digit1")->scan == 0x02, "digits");
    expect(kb::lookup("ArrowLeft")->scan == 0xE04B && kb::lookup("NumpadEnter")->scan == 0xE01C && kb::lookup("ControlRight")->scan == 0xE01D, "extended keys");
    expect(kb::lookup("F24")->vk == 0x87 && kb::lookup("IntlBackslash")->vk == 0xE2 && kb::lookup("ContextMenu")->vk == 0x5D, "function, intl and menu keys");
    expect(kb::lookup("ShiftRight")->modifier && !kb::lookup("CapsLock")->modifier && !kb::lookup("NumLock") && !kb::lookup("Fn"), "modifiers; NumLock and unknown codes are absent");
    expect(Policy::utf16("a\xC3\xA9\xE2\x82\xAC\xF0\x9F\x98\x80") == units({0x61, 0xE9, 0x20AC, 0xD83D, 0xDE00}), "UTF-8 to UTF-16");
    expect(refusal([] { Policy::utf16("\xC3"); }) == "invalid-input" && refusal([] { Policy::utf16("\xED\xA0\x80"); }) == "invalid-input", "invalid UTF-8 refuses");
    expect(Policy::keyChar("Enter", "Enter", 0) == L"\r" && Policy::keyChar("NumpadEnter", "Enter", kb::kShift) == L"\r", "Enter keypress is CR");
    expect(Policy::keyChar("Space", " ", 0) == L" " && Policy::keyChar("KeyA", "A", kb::kShift) == L"A", "printable keys");
    expect(Policy::keyChar("KeyE", "\xE2\x82\xAC", kb::kControl | kb::kAlt) == units({0x20AC}), "AltGr typing");
    expect(Policy::keyChar("KeyA", "a", kb::kControl).empty() && Policy::keyChar("KeyA", "a", kb::kAlt).empty() && Policy::keyChar("KeyA", "a", kb::kCommand).empty(), "shortcuts produce no keypress");
    expect(Policy::keyChar("Tab", "Tab", 0).empty() && Policy::keyChar("Backspace", "Backspace", 0).empty() && Policy::keyChar("KeyA", "Process", 0).empty()
      && Policy::keyChar("KeyA", "Dead", 0).empty(), "named keys, IME and dead keys produce no fallback keypress");
  }
  {
    Policy p;
    expect(refusal([&] { p.action(key("down", "KeyA", "a"), keyEffect(key("down", "KeyA", "a"))); }) == "source-unavailable", "ungated action refuses");
    const auto g = p.acquire(); expect(p.gated() && g == p.generation(), "acquire gates and returns generation");
    expect(refusal([&] { p.acquire(); }) == "source-busy", "second acquire refuses");
    const auto down = key("down", "KeyA", "a");
    auto plan = p.action(down, keyEffect(down));
    expect(plan.events.size() == 1 && plan.events[0].type == NativeEvent::KeyDown && plan.events[0].vk == 'A' && plan.events[0].scan == 0x1E && plan.events[0].flags == 0 && !plan.events[0].system,
      "a keydown is one RAWKEYDOWN with the table's virtual key and scan code; recorded modifiers only");
    expect(plan.expect == std::vector<std::vector<std::string>>{{"keydown"}} && plan.editable == std::vector<bool>{false} && plan.suppress.empty(), "keydown expectation");
    expect(plan.verify(Json::array({fact("keydown", "KeyA", "a")})).empty(), "matching facts verify");
    expect(plan.verify(Json::array({fact("keydown", "KeyA", "\xD1\x84")})) == "keyboard-layout-mismatch", "a different key (layout) fails closed");
    expect(plan.verify(Json::array({fact("keydown", "KeyQ", "a")})) == "keyboard-layout-mismatch", "a different code fails closed");
    expect(plan.verify(Json::array()) == "keyboard-receipt-invalid", "missing facts refuse");
    expect(refusal([&] { p.action(down, keyEffect(down)); }) == "keyboard-state-conflict", "a second fresh down of a held key refuses");
    const auto repeat = key("down", "KeyA", "a", mods(), 0, true); plan = p.action(repeat, keyEffect(repeat));
    expect(plan.events[0].flags == kb::kIsRepeat && plan.events[0].repeat, "repeat flag");
    const auto up = key("up", "KeyA", "a"); plan = p.action(up, keyEffect(up));
    expect(plan.events.size() == 1 && plan.events[0].type == NativeEvent::KeyUp && plan.expect[0] == std::vector<std::string>{"keyup"}, "a keyup is one KEYUP");
    expect(p.action(up, keyEffect(up)).empty(), "an up of a key no longer held is state-only");
    const auto orphan = key("down", "KeyB", "b", mods(), 0, true);
    expect(refusal([&] { p.action(orphan, keyEffect(orphan)); }) == "keyboard-state-conflict", "a repeat of a key that is not held refuses");
  }
  {
    Policy p; p.acquire();
    const auto shift = key("down", "ShiftRight", "Shift", mods(true), 2);
    auto plan = p.action(shift, keyEffect(shift));
    expect(plan.events[0].flags == (kb::kShift | kb::kIsRight) && plan.events[0].vk == 0x10 && plan.events[0].scan == 0x36, "right shift: modifier and location flags");
    const auto a = key("down", "KeyA", "A", mods(true));
    plan = p.action(a, keyEffect(a)); expect(plan.events[0].flags == kb::kShift && plan.events[0].checkKey && plan.events[0].mods == 1, "shift capital: flags and DOM bits");
    // A blocked (masked) modifier: the effect may drop it; the key is not compared because the app sees another one.
    const auto b = key("down", "KeyB", "B", mods(true));
    plan = p.action(b, keyEffect(b, mods())); expect(plan.events[0].flags == 0 && !plan.events[0].checkKey, "masked modifier: no key comparison");
    const auto c = key("down", "KeyD", "d");
    expect(refusal([&] { p.action(c, keyEffect(c, mods(true))); }) == "keyboard-effect-mismatch", "an effect cannot add a modifier");
    Json changed = keyEffect(c); changed["code"] = "KeyE";
    expect(refusal([&] { p.action(c, changed); }) == "keyboard-effect-mismatch", "an effect cannot change the code");
    const auto pad = key("down", "Numpad5", "5", mods(), 3); plan = p.action(pad, keyEffect(pad));
    expect(plan.events[0].flags == kb::kKeyPad && plan.events[0].vk == 0x65, "numpad location flag");
    const auto caps = key("down", "KeyF", "F", mods(false, false, false, false, true)); plan = p.action(caps, keyEffect(caps));
    expect(plan.events[0].flags == kb::kCapsLock && plan.events[0].mods == 16, "CapsLock flag");
    const auto alt = key("down", "KeyG", "g", mods(false, false, true)); plan = p.action(alt, keyEffect(alt));
    expect(plan.events[0].system, "Alt without Ctrl is a system key");
    const auto altgr = key("down", "KeyH", "h", mods(false, true, true)); plan = p.action(altgr, keyEffect(altgr));
    expect(!plan.events[0].system, "Ctrl+Alt is not a system key");
    const auto f10 = key("down", "F10", "F10"); plan = p.action(f10, keyEffect(f10)); expect(plan.events[0].system, "F10 is a system key");
    const auto process = key("down", "KeyJ", "Process"); plan = p.action(process, keyEffect(process));
    expect(plan.events[0].vk == kb::kProcessKey && plan.events[0].scan == 0x24, "a key recorded during composition is VK_PROCESSKEY: no second edit");
  }
  {
    // Whole-clip refusals, also enforced natively.
    Policy p; p.acquire();
    auto refused = [&](const Json& r) { return refusal([&] { p.action(r, keyEffect(r)); }); };
    expect(refused(key("down", "Fn", "Fn")) == "unsupported-key-code", "unknown code");
    expect(refused(key("down", "KeyA", "a", mods(false, false, false, false, false, true))) == "unrepresentable-modifiers", "NumLock");
    expect(refused(key("down", "KeyC", "c", mods(false, true))) == "clipboard-shortcut", "Ctrl+C");
    expect(refused(key("down", "KeyV", "v", mods(false, false, false, true))) == "clipboard-shortcut", "Meta+V");
    expect(refused(key("down", "Insert", "Insert", mods(true))) == "clipboard-shortcut" && refused(key("down", "Delete", "Delete", mods(true))) == "clipboard-shortcut", "Shift+Insert, Shift+Delete");
    expect(refused(key("down", "KeyC", "\xC4\x87", mods(false, true, true))).empty(), "AltGr+C is typing");
  }
  {
    // Exactly one CHAR route per keydown.
    Policy p; p.acquire();
    expect(refusal([&] { p.action(text("start", "a", "insertText"), charEffect("a")); }) == "keyboard-char-unassociated", "a CHAR needs a delivered keydown");
    const auto down = key("down", "KeyA", "a"); p.action(down, keyEffect(down));
    expect(refusal([&] { p.action(text("start", "a", "insertText"), charEffect("b")); }) == "keyboard-effect-mismatch", "the CHAR is the committed text");
    auto plan = p.action(text("start", "a", "insertText"), charEffect("a"));
    expect(plan.events.size() == 1 && plan.events[0].type == NativeEvent::Char && plan.events[0].vk == 'a' && plan.events[0].scan == 0x1E && plan.expect[0] == std::vector<std::string>{"keypress"}, "one CHAR per unit");
    expect(refusal([&] { p.action(text("start", "a", "insertText"), charEffect("a")); }) == "keyboard-char-unassociated", "text is typed once");
    const auto enter = key("down", "Enter", "Enter"); p.action(enter, keyEffect(enter));
    plan = p.action(text("start", "", "insertLineBreak"), charEffect("\r")); expect(plan.events.size() == 1 && plan.events[0].vk == '\r', "line break is CR");
    const auto smile = key("down", "KeyS", "\xF0\x9F\x98\x80"); p.action(smile, keyEffect(smile));
    plan = p.action(text("start", "\xF0\x9F\x98\x80", "insertText"), charEffect("\xF0\x9F\x98\x80"));
    expect(plan.events.size() == 2 && plan.expect[0].empty() && plan.expect[1] == std::vector<std::string>{"keypress"}, "a surrogate pair is one keypress");
    const auto q = key("down", "KeyQ", "q"); p.action(q, keyEffect(q)); p.keyPrevented();
    expect(p.action(text("start", "q", "insertText"), charEffect("q")).empty(), "a prevented keydown suppresses its CHAR");
    const auto w = key("down", "KeyW", "w"); p.action(w, keyEffect(w));
    expect(refusal([&] { p.action(text("start", "\x01", "insertText"), charEffect("\x01")); }) == "unrepresentable-text", "control characters refuse");
    expect(refusal([&] { p.action(text("start", "w", "insertText", "text"), charEffect("w")); }) == "keyboard-effect-mismatch", "a committed edit is not a CHAR");
  }
  {
    // Review F2: a keydown without a recorded text transaction still produces its keypress (button Enter, page Space).
    Policy p; p.acquire();
    const auto enter = key("down", "Enter", "Enter"), enterUp = key("up", "Enter", "Enter");
    p.action(enter, keyEffect(enter));
    auto plan = p.action(enterUp, charEffect("\r")); expect(plan.events.size() == 1 && plan.events[0].vk == '\r' && plan.events[0].scan == 0x1C, "Enter keypress before its keyup");
    const auto space = key("down", "Space", " "), next = key("down", "KeyK", "k");
    p.action(space, keyEffect(space));
    plan = p.action(next, charEffect(" ")); expect(plan.events.size() == 1 && plan.events[0].vk == ' ', "Space keypress before the next key");
    expect(refusal([&] { p.action(next, charEffect("x")); }) == "keyboard-char-unassociated", "once per keydown");
    const auto ctrlA = key("down", "KeyA", "a", mods(false, true)); p.action(ctrlA, keyEffect(ctrlA));
    expect(refusal([&] { p.action(ctrlA, charEffect("a")); }) == "keyboard-effect-mismatch", "Ctrl+A has no keypress");
  }
  {
    // IME: set, commit and cancel each verify the recorded composition record and need a focused editable target.
    Policy p; p.acquire();
    const Json id = "ime-3";
    expect(refusal([&] { p.action(text("update", "ni", "compositionupdate", "key", id), ime("set", "no")); }) == "keyboard-effect-mismatch", "composition text must match");
    auto plan = p.action(text("update", "ni", "compositionupdate", "key", id), ime("set", "ni"));
    expect(plan.events[0].type == NativeEvent::ImeSet && plan.events[0].text == L"ni" && plan.editable[0] && p.composing(), "ImeSetComposition");
    plan = p.action(text("commit", "\xE6\x97\xA5", "compositionend", "key", id), ime("commit", "\xE6\x97\xA5"));
    expect(plan.events[0].type == NativeEvent::ImeCommit && plan.events[0].text == units({0x65E5}) && !p.composing(), "ImeCommitText");
    expect(p.action(text("cancel", "", "compositionend", "key", id), ime("cancel")).empty(), "cancel without a replay composition sends nothing");
    plan = p.action(text("start", "\xF0\x9F\x91\x8D", "insertText", "text", nullptr, 4), ime("commit", "\xF0\x9F\x91\x8D"));
    expect(plan.events[0].type == NativeEvent::ImeCommit, "a committed edit without a key is ImeCommitText");
    expect(refusal([&] { p.action(text("start", "x", "insertFromPaste", "text", nullptr, 5), ime("commit", "x")); }) == "keyboard-effect-mismatch", "paste is never replayed");
  }
  {
    // Cancellation without activation: composition cancel, then keys, then modifiers with flags decreasing to neutral.
    Policy p; p.acquire();
    const auto shift = key("down", "ShiftLeft", "Shift", mods(true), 1), a = key("down", "KeyA", "A", mods(true));
    p.action(shift, keyEffect(shift)); p.action(a, keyEffect(a));
    p.action(text("update", "x", "compositionupdate", "key", "ime-1"), ime("set", "x"));
    const auto plan = p.cancel();
    expect(plan.events.size() == 3 && plan.events[0].type == NativeEvent::ImeCancel && plan.editable[0], "the composition is cancelled first, never committed");
    expect(plan.events[1].type == NativeEvent::KeyUp && plan.events[1].vk == 'A' && plan.events[1].flags == kb::kShift, "ordinary key up while shift is still down");
    expect(plan.events[2].type == NativeEvent::KeyUp && plan.events[2].vk == 0x10 && plan.events[2].flags == kb::kIsLeft, "shift up last, flags neutral");
    expect(!plan.suppress.empty() && plan.verify(Json::array()).empty(), "cleanup suppresses activation and is not compared");
    expect(p.held() == 0 && !p.composing() && p.cancel().empty(), "nothing stays held");
    const auto up = key("up", "KeyA", "A", mods(true)); expect(p.action(up, keyEffect(up)).empty(), "a cancelled key's later up sends nothing");
    auto r = p.release(); expect(r.cancel.empty() && r.resynced && !p.gated(), "release with nothing held is resynced");
  }
  {
    // Live fence: delivered live keys are the app's; muted ones never release into the app; Escape stays live.
    Policy p; bool neutral = false;
    expect(p.live({LiveKey::Down, 'A', 0x1E}) && p.live({LiveKey::Char, 'a', 0x1E}), "ungated live key and char are delivered");
    expect(p.liveIme(LiveIme::Compose), "ungated live composition is delivered");
    p.acquire();
    auto take = p.takeover();
    expect(take.events.size() == 2 && take.events[0].type == NativeEvent::ImeCancel && take.events[1].type == NativeEvent::KeyUp && take.events[1].vk == 'A', "takeover cancels the live composition and key");
    expect(!p.live({LiveKey::Down, 'B', 0x30}) && !p.live({LiveKey::Char, 'b', 0x30}), "gated live input is muted");
    expect(p.live({LiveKey::Down, 0x1B, 0x01}) && p.live({LiveKey::Up, 0x1B, 0x01}), "Escape stays live");
    expect(!p.live({LiveKey::Up, 'A', 0x1E}), "the taken-over key's physical up is muted");
    auto r = p.release(); expect(!r.resynced && p.awaitingResync(), "a held live key and composition await resync");
    expect(!p.live({LiveKey::Down, 'B', 0x30, }) , "a repeat of a muted key stays muted after release");
    expect(!p.live({LiveKey::Up, 'B', 0x30}, &neutral) && !neutral, "its up is muted; the composition is still open");
    expect(!p.liveIme(LiveIme::Commit, &neutral) && neutral && !p.awaitingResync(), "the muted composition's end is neutral evidence");
    expect(p.live({LiveKey::Down, 'C', 0x2E}) && p.live({LiveKey::Char, 'c', 0x2E}) && p.live({LiveKey::Up, 'C', 0x2E}), "fresh live input is delivered again");
    p.acquire(); p.live({LiveKey::Down, 'D', 0x20}); r = p.release(); expect(!r.resynced, "held at release");
    p.liveFocusLost(&neutral); expect(neutral && !p.awaitingResync() && p.liveHeld() == 0, "live focus loss is neutral evidence");
  }
  return failures;
}
