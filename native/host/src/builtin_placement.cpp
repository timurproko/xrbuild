#include "builtin_placement.h"

#include <bcrypt.h>

#include <algorithm>
#include <cwctype>
#include <map>

namespace placement {
namespace {

std::wstring upper(std::wstring value) {
  std::transform(value.begin(), value.end(), value.begin(), [](wchar_t c) { return (wchar_t)std::towupper(c); });
  return value;
}
bool hex(const std::string& value, size_t length) {
  return value.size() == length && std::all_of(value.begin(), value.end(), [](char c) { return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'); });
}

/** Every active display by the GDI name of the screen it shows: two entries mean a cloned screen. */
std::map<std::wstring, std::vector<std::string>> activeTargets() {
  std::map<std::wstring, std::vector<std::string>> found;
  for (int attempt = 0; attempt < 3; attempt++) {
    UINT32 paths = 0, modes = 0;
    if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &paths, &modes) != ERROR_SUCCESS || !paths || paths > 4096 || modes > 4096) break;
    std::vector<DISPLAYCONFIG_PATH_INFO> path(paths);
    std::vector<DISPLAYCONFIG_MODE_INFO> mode((std::max)(modes, 1u));
    const LONG result = QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, &paths, path.data(), &modes, mode.data(), nullptr);
    if (result == ERROR_INSUFFICIENT_BUFFER) continue;  // the displays changed meanwhile
    if (result != ERROR_SUCCESS) break;
    for (UINT32 i = 0; i < paths; i++) {
      DISPLAYCONFIG_SOURCE_DEVICE_NAME source{};
      source.header = {DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME, sizeof(source), path[i].sourceInfo.adapterId, path[i].sourceInfo.id};
      if (DisplayConfigGetDeviceInfo(&source.header) != ERROR_SUCCESS) continue;
      DISPLAYCONFIG_TARGET_DEVICE_NAME target{};
      target.header = {DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME, sizeof(target), path[i].targetInfo.adapterId, path[i].targetInfo.id};
      const bool named = DisplayConfigGetDeviceInfo(&target.header) == ERROR_SUCCESS;
      found[upper(source.viewGdiDeviceName)].push_back(named ? targetKey(target.monitorDevicePath) : "");
    }
    break;
  }
  return found;
}
std::vector<Screen> liveScreens() {
  std::vector<Screen> screens;
  EnumDisplayMonitors(nullptr, nullptr, [](HMONITOR monitor, HDC, LPRECT, LPARAM data) -> BOOL {
    MONITORINFOEXW info{};
    info.cbSize = sizeof(info);
    if (GetMonitorInfoW(monitor, reinterpret_cast<MONITORINFO*>(&info)))
      reinterpret_cast<std::vector<Screen>*>(data)->push_back({info.rcMonitor, info.szDevice, ""});
    return TRUE;
  }, reinterpret_cast<LPARAM>(&screens));
  const auto targets = activeTargets();
  for (Screen& screen : screens)
    if (const auto at = targets.find(upper(screen.device)); at != targets.end() && at->second.size() == 1) screen.targetKey = at->second[0];
  return screens;
}
std::wstring liveWindowDevice(HWND window) {
  const HMONITOR monitor = window ? MonitorFromWindow(window, MONITOR_DEFAULTTONULL) : nullptr;
  MONITORINFOEXW info{};
  info.cbSize = sizeof(info);
  return monitor && GetMonitorInfoW(monitor, reinterpret_cast<MONITORINFO*>(&info)) ? info.szDevice : L"";
}

}  // namespace

const char* code(Outcome outcome) {
  switch (outcome) {
    case Outcome::ok: return "";
    case Outcome::ambiguous: return "ambiguous";
    case Outcome::mismatch: return "mismatch";
    default: return "unavailable";
  }
}
const char* text(Outcome outcome) {
  switch (outcome) {
    case Outcome::ok: return "the selected monitor is ready";
    case Outcome::ambiguous: return "the selected monitor cannot be told from another one";
    case Outcome::mismatch: return "the window did not open on the selected monitor";
    default: return "the selected monitor is disconnected, changed or cannot be identified";
  }
}

std::string targetKey(const std::wstring& devicePath) {
  if (devicePath.size() < 8 || devicePath.size() > 127) return "";
  std::string input = "app-monitor-target/v1\n";
  for (const wchar_t c : devicePath) {
    if (c < 0x21 || c > 0x7e) return "";
    input.push_back(c >= L'a' && c <= L'z' ? char(c - 32) : char(c));
  }
  unsigned char digest[32]{};
  if (BCryptHash(BCRYPT_SHA256_ALG_HANDLE, nullptr, 0, reinterpret_cast<PUCHAR>(input.data()), (ULONG)input.size(), digest, sizeof(digest)) != 0) return "";
  std::string key;
  for (const unsigned char byte : digest) { key.push_back("0123456789abcdef"[byte >> 4]); key.push_back("0123456789abcdef"[byte & 15]); }
  return key;
}
bool validKey(const std::string& key) { return hex(key, 64); }
bool validLaunch(const std::string& launch) { return hex(launch, 32); }

Observations live() { return {liveScreens, liveWindowDevice}; }

Result resolve(const std::string& key, const std::vector<Screen>& screens) {
  Result result;
  if (!validKey(key)) return result;
  for (const Screen& screen : screens) {
    if (screen.targetKey != key) continue;
    if (result) return {Outcome::ambiguous};
    result = {Outcome::ok, screen.rect, screen.device};
  }
  return result;
}
Result confirm(const std::string& key, const Observations& observe, HWND window) {
  const std::wstring device = observe.windowDevice(window);
  // The window's screen is read first and its meaning after it: a name Windows reuses meanwhile does not match.
  const Result chosen = resolve(key, observe.screens());
  if (!chosen) return chosen;
  return !device.empty() && upper(device) == upper(chosen.device) ? chosen : Result{Outcome::mismatch};
}
Result place(const std::string& key, const Observations& observe, const std::function<HWND(const RECT&)>& create,
             const std::function<void()>& show) {
  Result result = resolve(key, observe.screens());
  if (!result) return result;
  const HWND window = create(result.rect);
  if (!(result = confirm(key, observe, window))) return result;
  show();
  return confirm(key, observe, window);
}

std::string record(const std::string& launch, Outcome outcome) {
  std::string line = "@monitor-placement {\"v\":1,\"launch\":\"" + launch + "\",\"ok\":" + (outcome == Outcome::ok ? "true" : "false");
  if (outcome != Outcome::ok) line += std::string(",\"code\":\"") + code(outcome) + "\"";
  return line + "}";
}

}  // namespace placement
