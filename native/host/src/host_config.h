#pragma once
// Which provider runs each role and what configuration each gets (design D7).
//
// Sources, strongest first: the command line (--input= ..., --plugin.<name>.<key>=<value>), the
// config file (--config=, else <exe>\app.json written by a packager; a project manifest has
// the same shape), then the defaults (no input providers, display desktop, no platform).
// `inputs` selects multiple providers and gates browser Mouse/Keyboard; legacy `input` still works.
#include <string>
#include <vector>

#include "args.h"
#include "frame_governor.h"
#include "json_util.h"

namespace hostcfg {

struct Selection {
  std::string input, display, platform, displayFallback;
  std::vector<std::string> inputs;  // host providers only; mouse and keyboard are browser inputs
  bool mouse = true, keyboard = true;  // legacy configs leave both on
  // How the app starts: a package records its Run preset's 2D/3D view and camera projection; the command line wins.
  std::string view = "3d", cameraProjection = "perspective";
  // The app's cursor style (the runtime's names, checked there); empty: the runtime default.
  std::string cursor;
  // The app's cursor scale, 0.5 to 3; 0: not set (the runtime default, 1).
  double cursorScale = 0;
  // The app's version for the page (host info appVersion): a package's build version, a panel run's manifest
  // version; empty: none known.
  std::string appVersion;
  // The app may open the microphone (see microphone_permission.h): `"microphone": true`, which the panel and the packager
  // write for an app whose componentLibraries declares Voice Assistant. Anything else, a background renderer or an icon
  // render: false.
  bool microphone = false;
};

// Reads a JSON object from `path`. Missing file: false with an empty error.
bool loadFile(const std::wstring& path, nlohmann::json* out, std::string* error);

// Whether the page frame-rate governor runs: --frame-governor= wins, else a false `frameGovernor` in the desktop
// plugin block (the Run setting) or at the top of the config file turns it off; the default is on.
bool frameGovernorEnabled(const nlohmann::json& file, const HostArgs& args);
// The governor's floor, tracking target and rate step: `frameGovernorMinFps`, `frameGovernorTargetHz` and
// `frameGovernorStepFps` in the desktop plugin block (the Run settings) win over the same keys at the top of the config
// file (a package); out-of-range values are clamped.
framegov::Tuning frameGovernorTuning(const nlohmann::json& file);

// The package's shared data folder name, read before the host opens its log: `dataFolder` of the JSON object at `path`.
// Empty: no file, no name, or a name that is not one plain folder name (`rejected` says the last).
std::string earlyDataFolder(const std::wstring& path, bool* rejected = nullptr);

struct PackageStorage {
  bool present = false;
  bool valid = false;
  std::string domain;
  std::string packageId;
};
PackageStorage readPackageStorage(const nlohmann::json& file);

Selection selectRoles(const nlohmann::json& file, const HostArgs& args);

// Explicit URL/app folder overrides the package's published address. Empty means local/default page.
std::string selectUrl(const nlohmann::json& file, const HostArgs& args);

// "8000" -> 8000, "true" -> true, "[1,2]" -> [1,2], "\"x\"" -> "x", anything else -> the string itself.
nlohmann::json inferValue(const std::string& text);

// file.plugins[name] with every --plugin.<name>.<key>=<value> of `args` set on top; dotted keys
// create nested objects ("area.size" -> {"area":{"size":...}}).
nlohmann::json pluginConfig(const nlohmann::json& file, const std::string& name, const HostArgs& args);

}  // namespace hostcfg
