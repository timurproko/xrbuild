#pragma once
#include "json_util.h"
// Bound nesting before entering the recursive JSON decoder. Strings do not
// contribute structural depth; malformed syntax still goes through validation.
inline nlohmann::json parseMeshControl(const std::string& text, size_t maximum = 16384) {
  if (text.size() > maximum) return nullptr;
  int depth = 0; bool quoted = false, escaped = false;
  for (const char c : text) {
    if (quoted) { if (escaped) escaped = false; else if (c == '\\') escaped = true; else if (c == '"') quoted = false; }
    else if (c == '"') quoted = true;
    else if (c == '{' || c == '[') { if (++depth > 16) return nullptr; }
    else if (c == '}' || c == ']') { if (--depth < 0) return nullptr; }
  }
  if (quoted || depth) return nullptr;
  return nlohmann::json::parse(text, nullptr, false);
}
