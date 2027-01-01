#include "host_config.h"

#include "log.h"

#include <cmath>
#include <cstdio>
#include <cstring>
#include <algorithm>

namespace hostcfg {

bool loadFile(const std::wstring& path, nlohmann::json* out, std::string* error) {
  error->clear();
  FILE* f = nullptr;
  if (_wfopen_s(&f, path.c_str(), L"rb") != 0 || !f) return false;
  std::string text;
  char buf[4096];
  for (size_t n; (n = fread(buf, 1, sizeof(buf), f)) > 0;) text.append(buf, n);
  fclose(f);
  *out = nlohmann::json::parse(text, nullptr, false);  // never throws (see json_util.h)
  if (out->is_discarded()) {
    *error = "not valid JSON";
    return false;
  }
  if (!out->is_object()) {
    *error = "not a JSON object";
    return false;
  }
  return true;
}

std::string earlyDataFolder(const std::wstring& path, bool* rejected) {
  if (rejected) *rejected = false;
  nlohmann::json file;
  std::string error;
  if (!loadFile(path, &file, &error)) return "";
  const std::string name = jsonOr(file, "dataFolder", "");
  if (name.empty()) return "";
  if (!logx::validDataFolder(name)) { if (rejected) *rejected = true; return ""; }
  return name;
}

PackageStorage readPackageStorage(const nlohmann::json& file) {
  PackageStorage result;
  if (!file.is_object() || !file.contains("packageStorage")) return result;
  result.present = true;
  const auto& storage = file["packageStorage"];
  if (!storage.is_object() || file.contains("dataFolder") || !storage.contains("version") ||
      !storage["version"].is_number_integer() || storage["version"] != 1 ||
      !storage.contains("domain") || !storage.contains("packageId") || !storage["packageId"].is_string()) return result;
  if (!storage["domain"].is_null() && !storage["domain"].is_string()) return result;
  result.packageId = storage["packageId"].get<std::string>();
  if (storage["domain"].is_string()) {
    result.domain = storage["domain"].get<std::string>();
    if (!logx::validDataFolder(result.domain)) return result;
  }
  if (!logx::validDataFolder(result.packageId)) return result;
  if (result.domain.empty() && _stricmp(result.packageId.c_str(), "host") == 0) return result;
  result.valid = true;
  return result;
}

static std::string stringAt(const nlohmann::json& j, const char* key) { return jsonOr(j, key, ""); }

std::string selectUrl(const nlohmann::json& file, const HostArgs& args) {
  if (!args.url.empty()) return args.url;
  if (!args.appDir.empty()) return "";
  return stringAt(file, "url");
}

Selection selectRoles(const nlohmann::json& file, const HostArgs& args) {
  if (args.background) {
    Selection b{"none", "desktop", "", "", {}, false, false};
    b.view = args.view;
    b.cameraProjection = args.cameraProjection;
    return b;
  }
  Selection s;
  s.view = args.view;
  s.cameraProjection = args.cameraProjection;
  if (!args.viewGiven) {
    const std::string v = stringAt(file, "view");
    if (v == "2d" || v == "3d") s.view = v;
  }
  if (!args.projectionGiven) {
    const std::string v = stringAt(file, "cameraProjection");
    if (v == "perspective" || v == "orthographic") s.cameraProjection = v;
  }
  {
    // A style name only (lowercase words and dashes): the runtime resolves it against its own list.
    const std::string c = stringAt(file, "cursor");
    if (!c.empty() && c.size() <= 32 && std::all_of(c.begin(), c.end(), [](char ch) { return (ch >= 'a' && ch <= 'z') || ch == '-'; })) s.cursor = c;
    // The cursor's size factor: a number from 0.5 to 3 (the runtime rounds it to its 0.1 steps); anything else is ignored.
    if (auto scale = file.find("cursorScale"); scale != file.end() && scale->is_number()) {
      const double v = scale->get<double>();
      if (v >= 1.0 && v <= 5.0) s.cursorScale = v;
    }
  }
  {
    // 1 to 32 letters, digits, dots, dashes and pluses, starting with a letter or digit (the runtime's isAppVersion).
    const std::string v = stringAt(file, "appVersion");
    const auto allowed = [](char ch) { return (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch == '.' || ch == '-' || ch == '+'; };
    if (!v.empty() && v.size() <= 32 && std::all_of(v.begin(), v.end(), allowed) && v[0] != '.' && v[0] != '-' && v[0] != '+') s.appVersion = v;
  }
  s.microphone = jsonOr(file, "microphone", false);
  s.input = !args.input.empty() ? args.input : stringAt(file, "input");
  s.display = !args.display.empty() ? args.display : stringAt(file, "display");
  s.platform = !args.platform.empty() ? args.platform : stringAt(file, "platform");
  s.displayFallback = !args.displayFallback.empty() ? args.displayFallback : stringAt(file, "displayFallback");
  if (s.input.empty()) s.input = "none";
  if (!args.input.empty()) {
    if (s.input != "none") s.inputs.push_back(s.input);
  } else if (auto list = file.find("inputs"); list != file.end() && list->is_array()) {
    s.mouse = s.keyboard = false;
    for (const auto& item : *list) {
      if (!item.is_string()) continue;
      const std::string name = item.get<std::string>();
      if (name == "mouse") s.mouse = true;
      else if (name == "keyboard") s.keyboard = true;
      else if (name != "none" && !name.empty() && std::find(s.inputs.begin(), s.inputs.end(), name) == s.inputs.end())
        s.inputs.push_back(name);
    }
  } else if (s.input != "none") s.inputs.push_back(s.input);
  if (s.display.empty()) s.display = "desktop";
  if (s.platform == "none") s.platform.clear();
  return s;
}

nlohmann::json inferValue(const std::string& text) {
  if (text.empty()) return text;
  nlohmann::json v = nlohmann::json::parse(text, nullptr, false);
  return v.is_discarded() ? nlohmann::json(text) : v;
}

nlohmann::json pluginConfig(const nlohmann::json& file, const std::string& name, const HostArgs& args) {
  nlohmann::json cfg = nlohmann::json::object();
  if (auto ps = file.find("plugins"); ps != file.end() && ps->is_object())
    if (auto p = ps->find(name); p != ps->end() && p->is_object()) cfg = *p;
  for (const HostArgs::PluginOption& o : args.pluginOptions) {
    if (o.plugin != name) continue;
    nlohmann::json* at = &cfg;
    size_t start = 0;
    for (size_t dot; (dot = o.key.find('.', start)) != std::string::npos; start = dot + 1) {
      nlohmann::json& next = (*at)[o.key.substr(start, dot - start)];
      if (!next.is_object()) next = nlohmann::json::object();
      at = &next;
    }
    (*at)[o.key.substr(start)] = inferValue(o.value);
  }
  return cfg;
}

bool frameGovernorEnabled(const nlohmann::json& file, const HostArgs& args) {
  if (args.frameGovernorGiven) return args.frameGovernor;
  auto off = [](const nlohmann::json& object) {
    const auto it = object.find("frameGovernor");
    return it != object.end() && it->is_boolean() && !it->get<bool>();
  };
  if (off(file)) return false;
  const auto plugins = file.find("plugins");
  if (plugins == file.end() || !plugins->is_object()) return true;
  const auto desktop = plugins->find("desktop");
  return desktop == plugins->end() || !desktop->is_object() || !off(*desktop);
}

static const nlohmann::json* desktopBlock(const nlohmann::json& file) {
  const auto plugins = file.find("plugins");
  if (plugins == file.end() || !plugins->is_object()) return nullptr;
  const auto desktop = plugins->find("desktop");
  return desktop != plugins->end() && desktop->is_object() ? &*desktop : nullptr;
}

framegov::Tuning frameGovernorTuning(const nlohmann::json& file) {
  framegov::Tuning tuning;
  const auto read = [](const nlohmann::json& object, const char* key, int* out) {
    const auto it = object.find(key);
    // Bounded before rounding: lround of a huge number is unspecified. clamped() then applies the real range.
    if (it != object.end() && it->is_number()) *out = static_cast<int>(std::lround((std::clamp)(it->get<double>(), -1000.0, 1000.0)));
  };
  for (const nlohmann::json* object : {&file, desktopBlock(file)}) {
    if (!object) continue;
    read(*object, "frameGovernorMinFps", &tuning.floorFps);
    read(*object, "frameGovernorTargetHz", &tuning.targetHz);
    read(*object, "frameGovernorStepFps", &tuning.stepFps);
  }
  return framegov::clamped(tuning);
}

}  // namespace hostcfg
