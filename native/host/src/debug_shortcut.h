#pragma once
#include "json_util.h"
#include <string>

// Canonical shortcuts use DOM codes (Ctrl+KeyD, Alt+Shift+F2, F12).
// Keep this grammar aligned with the panel's shortcut setting validator.
struct DebugShortcut {
  int key = 0;
  bool ctrl = false, alt = false, shift = false;
  bool held = false;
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
    if (!s.ctrl && !s.alt && s.key < 0x70) s.key = 0;
    return s;
  }
  // Swallow the matched key's down, repeats and up, even if a modifier is released first.
  bool consume(int vk, bool down, bool c, bool a, bool sh, bool repeat, bool* toggled) {
    *toggled = false;
    if (!key || vk != key) return false;
    if (!down && held) { held = false; return true; }
    if (down && (held || (c == ctrl && a == alt && sh == shift))) {
      if (!held && !repeat) { visible = !visible; *toggled = true; }
      held = true; return true;
    }
    return false;
  }
};
