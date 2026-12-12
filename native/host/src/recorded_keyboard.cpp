#include "recorded_keyboard.h"
#include <algorithm>
#include <stdexcept>
#include <utility>

namespace recordedinput {
namespace keyboard {
namespace {
[[noreturn]] void refuse(const char* code) { throw std::invalid_argument(code); }
constexpr int kEscape = 0x1B;
// Cleanup keys reach the app as tagged, default-cancelled keyups; anything else they could cause is stopped.
const std::vector<std::string> kCleanup = {"keyup", "keypress", "beforeinput", "input"};
const std::vector<std::string> kImeObserved = {"compositionupdate", "beforeinput", "input"};
struct Entry { const char* code; KeyCode key; };
// US physical codes -> Windows set-1 scan code (0xE0xx extended) and virtual key. Modifiers carry their DOM bit.
std::vector<Entry> table() {
  std::vector<Entry> t;
  const int letters[26] = {0x1E, 0x30, 0x2E, 0x20, 0x12, 0x21, 0x22, 0x23, 0x17, 0x24, 0x25, 0x26, 0x32, 0x31, 0x18, 0x19, 0x10, 0x13, 0x1F, 0x14, 0x16, 0x2F, 0x11, 0x2D, 0x15, 0x2C};
  static std::vector<std::string> names; names.reserve(128);
  auto add = [&](std::string name, int scan, int vk, uint32_t dom = 0) { names.push_back(std::move(name)); t.push_back({nullptr, {scan, vk, dom != 0, dom}}); };
  for (int i = 0; i < 26; ++i) add(std::string("Key") + char('A' + i), letters[i], 'A' + i);
  for (int i = 0; i < 10; ++i) add(std::string("Digit") + char('0' + i), i == 0 ? 0x0B : 0x01 + i, '0' + i);
  const int fscan[24] = {0x3B, 0x3C, 0x3D, 0x3E, 0x3F, 0x40, 0x41, 0x42, 0x43, 0x44, 0x57, 0x58, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6A, 0x6B, 0x6C, 0x6D, 0x6E, 0x76};
  for (int i = 0; i < 24; ++i) add("F" + std::to_string(i + 1), fscan[i], 0x70 + i);
  add("Minus", 0x0C, 0xBD); add("Equal", 0x0D, 0xBB); add("BracketLeft", 0x1A, 0xDB); add("BracketRight", 0x1B, 0xDD); add("Backslash", 0x2B, 0xDC);
  add("Semicolon", 0x27, 0xBA); add("Quote", 0x28, 0xDE); add("Backquote", 0x29, 0xC0); add("Comma", 0x33, 0xBC); add("Period", 0x34, 0xBE);
  add("Slash", 0x35, 0xBF); add("IntlBackslash", 0x56, 0xE2);
  add("Backspace", 0x0E, 0x08); add("Tab", 0x0F, 0x09); add("Enter", 0x1C, 0x0D); add("Escape", 0x01, 0x1B); add("Space", 0x39, 0x20);
  add("Insert", 0xE052, 0x2D); add("Delete", 0xE053, 0x2E); add("Home", 0xE047, 0x24); add("End", 0xE04F, 0x23); add("PageUp", 0xE049, 0x21);
  add("PageDown", 0xE051, 0x22); add("ArrowUp", 0xE048, 0x26); add("ArrowDown", 0xE050, 0x28); add("ArrowLeft", 0xE04B, 0x25); add("ArrowRight", 0xE04D, 0x27);
  add("ShiftLeft", 0x2A, 0x10, kDomShift); add("ShiftRight", 0x36, 0x10, kDomShift); add("ControlLeft", 0x1D, 0x11, kDomCtrl); add("ControlRight", 0xE01D, 0x11, kDomCtrl);
  add("AltLeft", 0x38, 0x12, kDomAlt); add("AltRight", 0xE038, 0x12, kDomAlt); add("MetaLeft", 0xE05B, 0x5B, kDomMeta); add("MetaRight", 0xE05C, 0x5C, kDomMeta);
  add("CapsLock", 0x3A, 0x14); add("ContextMenu", 0xE05D, 0x5D);
  const int pad[10] = {0x52, 0x4F, 0x50, 0x51, 0x4B, 0x4C, 0x4D, 0x47, 0x48, 0x49};
  for (int i = 0; i < 10; ++i) add(std::string("Numpad") + char('0' + i), pad[i], 0x60 + i);
  add("NumpadAdd", 0x4E, 0x6B); add("NumpadSubtract", 0x4A, 0x6D); add("NumpadMultiply", 0x37, 0x6A); add("NumpadDivide", 0xE035, 0x6F);
  add("NumpadDecimal", 0x53, 0x6E); add("NumpadEnter", 0xE01C, 0x0D);
  for (size_t i = 0; i < t.size(); ++i) t[i].code = names[i].c_str();
  return t;
}
const std::vector<Entry>& entries() { static const std::vector<Entry> t = table(); return t; }
uint32_t domBitOfVk(int vk) {
  switch (vk) { case 0x10: case 0xA0: case 0xA1: return kDomShift; case 0x11: case 0xA2: case 0xA3: return kDomCtrl;
    case 0x12: case 0xA4: case 0xA5: return kDomAlt; case 0x5B: case 0x5C: return kDomMeta; default: return 0; }
}
uint32_t flagOfDom(uint32_t bit) { return bit == kDomShift ? kShift : bit == kDomCtrl ? kControl : bit == kDomAlt ? kAlt : bit == kDomMeta ? kCommand : 0; }
uint32_t locationFlags(int location) { return location == 1 ? kIsLeft : location == 2 ? kIsRight : location == 3 ? kKeyPad : 0; }
bool high(wchar_t c) { return c >= 0xD800 && c <= 0xDBFF; }
bool low(wchar_t c) { return c >= 0xDC00 && c <= 0xDFFF; }
bool control(wchar_t c) { return c < 0x20 || (c >= 0x7F && c <= 0x9F); }
bool paired(const std::wstring& s) {
  for (size_t i = 0; i < s.size(); ++i) {
    if (high(s[i])) { if (i + 1 >= s.size() || !low(s[i + 1])) return false; ++i; }
    else if (low(s[i])) return false;
  }
  return true;
}
bool system(uint32_t flags, const std::string& code) { return (flags & kAlt) && !(flags & kControl) || code == "F10"; }
const std::string& text(const Json& v) { if (!v.is_string()) refuse("invalid-input"); return v.get_ref<const std::string&>(); }
} // namespace

const KeyCode* lookup(const std::string& code) {
  for (const auto& e : entries()) if (code == e.code) return &e.key;
  return nullptr;
}
const std::vector<std::string>& codes() {
  static const std::vector<std::string> list = [] { std::vector<std::string> l; for (const auto& e : entries()) l.emplace_back(e.code); return l; }();
  return list;
}
Json Plan::guard(uint64_t token) const {
  Json expectations = Json::array();
  for (const auto& e : expect) expectations.push_back(e);
  Json needs = Json::array(); for (bool e : editable) needs.push_back(e);
  return {{"token", token}, {"expect", expectations}, {"suppress", suppress}, {"editable", needs}};
}
std::string Plan::verify(const Json& facts) const {
  if (!suppress.empty()) return ""; // cleanup: no activation is possible; its keyups are tagged, not compared
  size_t at = 0;
  for (const auto& e : events) {
    if (e.type != NativeEvent::KeyDown && e.type != NativeEvent::KeyUp) continue;
    if (at >= 32) break; // the guard reports at most 32 key events
    if (!facts.is_array() || at >= facts.size() || !facts[at].is_array() || facts[at].size() != 7) return "keyboard-receipt-invalid";
    const auto& f = facts[at++];
    for (int i = 3; i < 6; ++i) if (!f[i].is_number_integer() || f[i].get<int64_t>() < 0 || f[i].get<int64_t>() > 255) return "keyboard-receipt-invalid";
    if (!f[0].is_string() || !f[1].is_string() || !f[2].is_string()) return "keyboard-receipt-invalid";
    if (f[0] != (e.type == NativeEvent::KeyDown ? "keydown" : "keyup")) return "keyboard-receipt-invalid";
    // The app sees what Chromium and the current OS layout make of these physical keys; a difference fails closed.
    if (f[1] != e.code || f[3].get<int>() != e.location || (f[4].get<int>() != 0) != e.repeat || f[5].get<uint32_t>() != e.mods
        || e.checkKey && f[2] != e.key) return "keyboard-layout-mismatch";
  }
  return "";
}
uint32_t Policy::modifierFlags(const Json& m) {
  if (!m.is_object() || m.size() != 6) refuse("invalid-input");
  for (const char* k : {"shift", "ctrl", "alt", "meta", "capsLock", "numLock"}) if (!m.contains(k) || !m.at(k).is_boolean()) refuse("invalid-input");
  if (m.at("numLock").get<bool>()) refuse("unrepresentable-modifiers");
  return (m.at("shift").get<bool>() ? kShift : 0) | (m.at("ctrl").get<bool>() ? kControl : 0) | (m.at("alt").get<bool>() ? kAlt : 0)
    | (m.at("meta").get<bool>() ? kCommand : 0) | (m.at("capsLock").get<bool>() ? kCapsLock : 0);
}
uint32_t Policy::domBits(uint32_t f) {
  return (f & kShift ? kDomShift : 0) | (f & kControl ? kDomCtrl : 0) | (f & kAlt ? kDomAlt : 0) | (f & kCommand ? kDomMeta : 0) | (f & kCapsLock ? kDomCaps : 0);
}
std::wstring Policy::utf16(const std::string& s) {
  std::wstring out; out.reserve(s.size());
  for (size_t i = 0; i < s.size();) {
    const unsigned char c = static_cast<unsigned char>(s[i]); uint32_t cp = 0; size_t n = 0;
    if (c < 0x80) { cp = c; n = 1; } else if ((c & 0xE0) == 0xC0) { cp = c & 0x1F; n = 2; } else if ((c & 0xF0) == 0xE0) { cp = c & 0x0F; n = 3; }
    else if ((c & 0xF8) == 0xF0) { cp = c & 0x07; n = 4; } else refuse("invalid-input");
    if (i + n > s.size()) refuse("invalid-input");
    for (size_t k = 1; k < n; ++k) { const unsigned char d = static_cast<unsigned char>(s[i + k]); if ((d & 0xC0) != 0x80) refuse("invalid-input"); cp = (cp << 6) | (d & 0x3F); }
    if (cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) refuse("invalid-input");
    if (cp >= 0x10000) { cp -= 0x10000; out.push_back(static_cast<wchar_t>(0xD800 + (cp >> 10))); out.push_back(static_cast<wchar_t>(0xDC00 + (cp & 0x3FF))); }
    else out.push_back(static_cast<wchar_t>(cp));
    i += n;
  }
  return out;
}
std::wstring Policy::keyChar(const std::string& code, const std::string& key, uint32_t flags) {
  // Ctrl alone, Alt alone (a system character) and Meta produce no keypress; Ctrl+Alt is AltGr, ordinary typing.
  if (!!(flags & kControl) != !!(flags & kAlt) || (flags & kCommand)) return {};
  if (code == "Enter" || code == "NumpadEnter") return L"\r";
  std::wstring w; try { w = utf16(key); } catch (const std::invalid_argument&) { return {}; }
  if (w.size() == 1 && !control(w[0]) && !high(w[0]) && !low(w[0])) return w;
  if (w.size() == 2 && high(w[0]) && low(w[1])) return w;
  return {};
}
uint64_t Policy::acquire() {
  if (gated_) refuse("source-busy");
  gated_ = true; awaiting_ = false; held_.clear(); composing_ = false; lastDown_ = false; lockFlags_ = 0;
  // Live keys held from here on must not later release into the app as orphan ups.
  muted_.insert(liveHeld_.begin(), liveHeld_.end()); mutedComposition_ = liveComposing_;
  return ++generation_;
}
Plan Policy::action(const Json& recorded, const Json& effect) {
  if (!gated_) refuse("source-unavailable");
  if (!recorded.is_object() || !effect.is_object()) refuse("invalid-input");
  const std::string type = effect.value("type", "");
  Plan plan;
  if (type == "key") {
    if (recorded.value("type", "") != "key") refuse("keyboard-effect-mismatch");
    for (const char* k : {"action", "code", "key", "location", "repeat"}) if (!effect.contains(k) || effect.at(k) != recorded.at(k)) refuse("keyboard-effect-mismatch");
    const uint32_t mods = modifierFlags(effect.at("modifiers")), recordedMods = modifierFlags(recorded.at("modifiers"));
    if (mods & ~recordedMods) refuse("keyboard-effect-mismatch");
    const std::string code = text(recorded.at("code")), key = text(recorded.at("key")), action = text(recorded.at("action"));
    const KeyCode* kc = lookup(code); if (!kc) refuse("unsupported-key-code");
    if (!recorded.at("location").is_number_integer() || recorded.at("location").get<int64_t>() < 0 || recorded.at("location").get<int64_t>() > 3 || !recorded.at("repeat").is_boolean()) refuse("invalid-input");
    const int location = recorded.at("location").get<int>(); const bool repeat = recorded.at("repeat").get<bool>();
    // Replay never touches the OS clipboard: clipboard shortcuts are refused (Ctrl+Alt is AltGr typing).
    const bool ctrl = recordedMods & kControl, alt = recordedMods & kAlt, meta = recordedMods & kCommand, shift = recordedMods & kShift;
    if (action == "down" && ((ctrl && !alt || meta) && (code == "KeyC" || code == "KeyV" || code == "KeyX") || code == "Insert" && (shift || ctrl) || code == "Delete" && shift)) refuse("clipboard-shortcut");
    Held h{code, key == "Process" ? kProcessKey : kc->vk, kc->scan, locationFlags(location), kc->domBit};
    auto found = std::find_if(held_.begin(), held_.end(), [&](const Held& x) { return x.code == code; });
    NativeEvent e; e.vk = h.vk; e.scan = h.scan; e.flags = mods | h.locationFlags | (repeat ? kIsRepeat : 0); e.system = system(mods, code);
    e.code = code; e.key = key; e.location = location; e.repeat = repeat; e.checkKey = mods == recordedMods; e.mods = domBits(mods);
    if (action == "down") {
      if (repeat != (found != held_.end())) refuse("keyboard-state-conflict");
      if (found == held_.end()) { if (held_.size() >= kHeldKeys) refuse("input-bound"); held_.push_back(h); }
      lastDown_ = true; charSent_ = false; prevented_ = false; lastKey_ = h; lastKeyValue_ = key; lastFlags_ = mods;
      e.type = NativeEvent::KeyDown; plan.expect.push_back({"keydown"});
    } else if (action == "up") {
      if (found == held_.end()) return plan; // already neutralized (focus loss, cancel): state-only
      held_.erase(found);
      e.type = NativeEvent::KeyUp; e.vk = kc->vk; plan.expect.push_back({"keyup"});
      if (key == "Process") e.vk = kProcessKey;
    } else refuse("invalid-input");
    lockFlags_ = mods & kCapsLock;
    plan.events.push_back(e); plan.editable.push_back(false);
    return plan;
  }
  if (type == "char") {
    const std::wstring chars = utf16(text(effect.at("text")));
    if (chars.empty() || chars.size() > kCharUnits || !paired(chars) || chars != L"\r" && std::any_of(chars.begin(), chars.end(), control)) refuse("unrepresentable-text");
    if (!lastDown_ || charSent_) refuse("keyboard-char-unassociated");
    const std::string rtype = recorded.value("type", "");
    if (rtype == "text") {
      // The committed text of the keydown's own text transaction (route key), never a guess from the key.
      const std::string inputType = recorded.value("inputType", "");
      if (recorded.value("route", "") != "key" || recorded.value("phase", "") != "start" || !recorded.at("compositionId").is_null()) refuse("keyboard-effect-mismatch");
      if (inputType == "insertText" ? chars != utf16(text(recorded.at("text"))) : (inputType != "insertParagraph" && inputType != "insertLineBreak") || chars != L"\r") refuse("keyboard-effect-mismatch");
    } else if (rtype == "key") {
      // No text transaction was recorded (a button, a form submit, page scroll): the keypress the keydown itself produces.
      const std::wstring expected = keyChar(lastKey_.code, lastKeyValue_, lastFlags_);
      if (expected.empty() || chars != expected) refuse("keyboard-effect-mismatch");
    } else refuse("keyboard-effect-mismatch");
    charSent_ = true;
    if (prevented_) return plan; // a consumed keydown: Chromium drops its characters, so nothing is sent
    for (const wchar_t c : chars) {
      NativeEvent e; e.type = NativeEvent::Char; e.vk = c; e.scan = lastKey_.scan; e.flags = lastFlags_; e.system = system(lastFlags_, "");
      plan.events.push_back(e); plan.editable.push_back(false);
      // A high surrogate alone dispatches nothing; the pair becomes one keypress at its low unit.
      plan.expect.push_back(high(c) ? std::vector<std::string>{} : std::vector<std::string>{"keypress"});
    }
    return plan;
  }
  if (type == "ime") {
    if (recorded.value("type", "") != "text") refuse("keyboard-effect-mismatch");
    const std::string action = effect.value("action", ""), phase = recorded.value("phase", ""), inputType = recorded.value("inputType", "");
    const bool composition = !recorded.at("compositionId").is_null();
    const std::wstring chars = utf16(text(effect.at("text")));
    if (!paired(chars)) refuse("unrepresentable-text");
    NativeEvent e;
    if (action == "set") {
      if (!composition || phase != "update" || inputType != "compositionupdate" || chars != utf16(text(recorded.at("text")))) refuse("keyboard-effect-mismatch");
      e.type = NativeEvent::ImeSet; e.text = chars; composing_ = true;
    } else if (action == "commit") {
      const bool ime = composition && phase == "commit" && inputType == "compositionend";
      const bool committed = !composition && recorded.value("route", "") == "text" && inputType == "insertText" && (phase == "start" || phase == "commit");
      if (!ime && !committed || chars.empty() || chars != utf16(text(recorded.at("text")))) refuse("keyboard-effect-mismatch");
      e.type = NativeEvent::ImeCommit; e.text = chars; composing_ = false;
    } else if (action == "cancel") {
      if (!composition || phase != "cancel") refuse("keyboard-effect-mismatch");
      if (!composing_) return plan;
      e.type = NativeEvent::ImeCancel; composing_ = false;
    } else refuse("invalid-input");
    plan.events.push_back(e); plan.expect.push_back(kImeObserved); plan.editable.push_back(true);
    return plan;
  }
  refuse("invalid-input");
}
void Policy::keyPrevented() { if (lastDown_) prevented_ = true; }
Plan Policy::releaseKeys(std::vector<Held> keys, uint32_t lockFlags, bool composition) {
  Plan plan; plan.suppress = kCleanup;
  // 1. A replay-owned composition is cancelled, never committed.
  if (composition) { NativeEvent e; e.type = NativeEvent::ImeCancel; plan.events.push_back(e); plan.expect.push_back(kImeObserved); plan.editable.push_back(true); }
  uint32_t mods = lockFlags;
  for (const auto& k : keys) mods |= flagOfDom(k.domBit);
  auto up = [&](const Held& k) {
    NativeEvent e; e.type = NativeEvent::KeyUp; e.vk = k.vk == kProcessKey ? 0 : k.vk; e.scan = k.scan; e.flags = mods | k.locationFlags; e.system = system(mods, k.code);
    if (!e.vk) { const KeyCode* kc = lookup(k.code); e.vk = kc ? kc->vk : 0; }
    plan.events.push_back(e); plan.expect.push_back({"keyup"}); plan.editable.push_back(false);
  };
  // 2. Ordinary keys first, 3. then modifiers, most recent first, their flags decreasing to neutral.
  for (const auto& k : keys) if (!k.domBit) up(k);
  for (auto k = keys.rbegin(); k != keys.rend(); ++k) if (k->domBit) { mods &= ~flagOfDom(k->domBit); up(*k); }
  return plan;
}
Plan Policy::cancel() {
  if (held_.empty() && !composing_) { lastDown_ = false; return {}; }
  Plan plan = releaseKeys(std::exchange(held_, {}), lockFlags_, composing_);
  composing_ = false; lastDown_ = false; ++generation_;
  return plan;
}
Plan Policy::takeover() {
  if (!gated_ || liveDelivered_.empty() && !liveCompositionDelivered_) return {};
  std::vector<Held> keys;
  for (const auto& [scan, vk] : liveDelivered_) keys.push_back({"", vk, scan, 0, domBitOfVk(vk)});
  Plan plan = releaseKeys(std::move(keys), 0, liveCompositionDelivered_);
  liveDelivered_.clear(); liveCompositionDelivered_ = false;
  return plan;
}
ReleaseResult Policy::release() {
  ReleaseResult result;
  if (!gated_) { result.resynced = liveHeld_.empty() && !liveComposing_; awaiting_ = !result.resynced && awaiting_; return result; }
  result.cancel = cancel();
  gated_ = false; ++generation_;
  // Physically held live keys (and an open live composition) stay muted until neutral; release never re-presses them.
  result.resynced = liveHeld_.empty() && !liveComposing_; awaiting_ = !result.resynced;
  return result;
}
void Policy::neutralLive(bool* becameNeutral) {
  if (awaiting_ && liveHeld_.empty() && !liveComposing_) { awaiting_ = false; if (becameNeutral) *becameNeutral = true; }
}
bool Policy::live(const LiveKey& in, bool* becameNeutral) {
  if (becameNeutral) *becameNeutral = false;
  // Escape is SDK return navigation, a shell action: never muted and never counted as muted state.
  if (in.vk == kEscape) return true;
  switch (in.action) {
    case LiveKey::Down:
      if (liveHeld_.size() < kHeldKeys || liveHeld_.contains(in.scan)) liveHeld_.insert(in.scan);
      if (gated_) { muted_.insert(in.scan); lastLiveDelivered_ = false; return false; }
      // A repeat of a key whose down was muted is not the app's key.
      if (muted_.contains(in.scan)) { lastLiveDelivered_ = false; return false; }
      if (liveDelivered_.size() < kHeldKeys || liveDelivered_.contains(in.scan)) liveDelivered_[in.scan] = in.vk;
      lastLiveDelivered_ = true; return true;
    case LiveKey::Char: return !gated_ && lastLiveDelivered_;
    case LiveKey::Up: {
      liveHeld_.erase(in.scan); liveDelivered_.erase(in.scan);
      const bool wasMuted = muted_.erase(in.scan) > 0;
      neutralLive(becameNeutral);
      // An up whose down was muted is not delivered; it only supplies neutral evidence.
      return !gated_ && !wasMuted;
    }
  }
  return false;
}
bool Policy::liveIme(LiveIme in, bool* becameNeutral) {
  if (becameNeutral) *becameNeutral = false;
  if (in == LiveIme::Compose) {
    liveComposing_ = true;
    if (gated_) { mutedComposition_ = true; return false; }
    if (mutedComposition_) return false;
    liveCompositionDelivered_ = true; return true;
  }
  const bool wasMuted = mutedComposition_;
  liveComposing_ = false; mutedComposition_ = false; liveCompositionDelivered_ = false;
  neutralLive(becameNeutral);
  return !gated_ && !wasMuted;
}
void Policy::liveFocusLost(bool* becameNeutral) {
  if (becameNeutral) *becameNeutral = false;
  liveHeld_.clear(); muted_.clear(); liveDelivered_.clear(); lastLiveDelivered_ = false;
  liveComposing_ = false; mutedComposition_ = false; liveCompositionDelivered_ = false;
  neutralLive(becameNeutral);
}
} // namespace keyboard
} // namespace recordedinput
