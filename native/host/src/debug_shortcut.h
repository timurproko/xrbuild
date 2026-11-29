#pragma once
#include "json_util.h"
#include <string>

// Canonical shortcuts use DOM codes (Ctrl+KeyD, Alt+Shift+F2, F12).
// Keep this grammar aligned with the panel's shortcut setting validator.
struct DebugShortcut {
  int key = 0;
  bool ctrl = false, alt = false, shift = false;
  bool held = false;
  bool numpadEnter = false;
  bool visible = false;

  static DebugShortcut fromConfig(const nlohmann::json& config) {
    DebugShortcut s;
    auto debug = config.find("debug");
    if (debug == config.end() || !debug->is_object()) return s;
    auto value = debug->find("shortcut");
    if (value == debug->end() || !value->is_string()) return s;
    std::string text = value->get<std::string>();
    auto take = [&](const char* prefix) {
      const std::string p(prefix);
      if (text.rfind(p, 0) != 0) return false;
      text.erase(0, p.size()); return true;
    };
    s.ctrl = take("Ctrl+"); s.alt = take("Alt+"); s.shift = take("Shift+");
    if (text.size() == 4 && text.rfind("Key", 0) == 0 && text[3] >= 'A' && text[3] <= 'Z') s.key = text[3];
    else if (text.size() == 6 && text.rfind("Digit", 0) == 0 && text[5] >= '0' && text[5] <= '9') s.key = text[5];
    else for (int i = 1; i <= 24; ++i) if (text == "F" + std::to_string(i)) s.key = 0x70 + i - 1;
    const bool functionKey = s.key >= 0x70 && s.key <= 0x87;
    struct NamedKey { const char* name; int vk; };
    static const NamedKey named[] = {
      {"Space", 0x20}, {"Enter", 0x0d}, {"Tab", 0x09}, {"Backspace", 0x08}, {"Delete", 0x2e}, {"Insert", 0x2d},
      {"Home", 0x24}, {"End", 0x23}, {"PageUp", 0x21}, {"PageDown", 0x22}, {"ArrowLeft", 0x25}, {"ArrowRight", 0x27}, {"ArrowUp", 0x26}, {"ArrowDown", 0x28},
      {"Minus", 0xbd}, {"Equal", 0xbb}, {"BracketLeft", 0xdb}, {"BracketRight", 0xdd}, {"Backslash", 0xdc}, {"Semicolon", 0xba}, {"Quote", 0xde}, {"Backquote", 0xc0}, {"Comma", 0xbc}, {"Period", 0xbe}, {"Slash", 0xbf},
      {"CapsLock", 0x14}, {"NumLock", 0x90}, {"ScrollLock", 0x91}, {"Pause", 0x13}, {"PrintScreen", 0x2c},
      {"NumpadAdd", 0x6b}, {"NumpadSubtract", 0x6d}, {"NumpadMultiply", 0x6a}, {"NumpadDivide", 0x6f}, {"NumpadDecimal", 0x6e}, {"NumpadEnter", 0x0d}, {"IntlBackslash", 0xe2}
    };
    for (const auto& item : named) if (text == item.name) s.key = item.vk;
    s.numpadEnter = text == "NumpadEnter";
    if (text.size() == 7 && text.rfind("Numpad", 0) == 0 && text[6] >= '0' && text[6] <= '9') s.key = 0x60 + text[6] - '0';
    if (!s.ctrl && !s.alt && !functionKey) s.key = 0;
    return s;
  }
  // Swallow the matched key's down, repeats and up, even if a modifier is released first.
  bool consume(int vk, bool down, bool c, bool a, bool sh, bool repeat, bool* toggled, bool extended = false, bool meta = false) {
    *toggled = false;
    if (!key || vk != key || (key == 0x0d && numpadEnter != extended)) return false;
    if (!down && held) { held = false; return true; }
    if (down && (held || (!meta && c == ctrl && a == alt && sh == shift))) {
      if (!held && !repeat) { visible = !visible; *toggled = true; }
      held = true; return true;
    }
    return false;
  }
};
