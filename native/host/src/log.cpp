#include "log.h"

#include <windows.h>
#include <shlobj.h>

#include <cctype>
#include <cstdarg>
#include <cstdio>
#include <mutex>

namespace {
std::mutex g_mutex;
FILE* g_file = nullptr;
LARGE_INTEGER g_freq{}, g_start{};
}  // namespace

std::wstring widen(const std::string& s) {
  if (s.empty()) return L"";
  int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0);
  std::wstring w((size_t)n, L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), w.data(), n);
  return w;
}

std::string narrow(const std::wstring& w) {
  if (w.empty()) return "";
  int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), nullptr, 0, nullptr, nullptr);
  std::string s((size_t)n, '\0');
  WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), s.data(), n, nullptr, nullptr);
  return s;
}

namespace logx {

namespace {
std::wstring exeStem() {
  wchar_t exe[MAX_PATH] = {};
  std::wstring stem = L"app-host";
  if (GetModuleFileNameW(nullptr, exe, MAX_PATH)) {
    std::wstring path = exe;
    const size_t slash = path.find_last_of(L"\\/"), dot = path.find_last_of(L'.');
    std::wstring name = path.substr(slash == std::wstring::npos ? 0 : slash + 1);
    if (dot != std::wstring::npos && dot > slash) name = name.substr(0, name.size() - (path.size() - dot));
    if (!name.empty()) stem = name;
  }
  return stem;
}

std::wstring localAppData() {
  wchar_t* base = nullptr;
  std::wstring dir;
  if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &base))) dir = base;
  CoTaskMemFree(base);
  return dir;
}

bool directoryExists(const std::wstring& path) {
  const DWORD attributes = GetFileAttributesW(path.c_str());
  return attributes != INVALID_FILE_ATTRIBUTES && (attributes & FILE_ATTRIBUTE_DIRECTORY);
}
}  // namespace

bool validDataFolder(const std::string& name) {
  if (name.empty() || name.size() > 64) return false;
  for (unsigned char c : name)
    if (c < 0x20 || std::string("\\/:*?\"<>|").find((char)c) != std::string::npos) return false;
  if (name.find_first_not_of('.') == std::string::npos || name.back() == '.' || name.back() == ' ') return false;
  std::string lower;
  for (unsigned char c : name) lower += (char)std::tolower(c);
  const std::string device = lower.substr(0, lower.find('.'));
  for (const char* reserved : {"con", "prn", "aux", "nul"}) if (device == reserved) return false;
  if (device.size() == 4 && (device.compare(0, 3, "com") == 0 || device.compare(0, 3, "lpt") == 0) && device[3] >= '0' && device[3] <= '9') return false;
  std::string squeezed;
  for (char c : lower) if (c != ' ' && c != '-' && c != '_') squeezed += c;
  return squeezed.find("xrbuild") == std::string::npos;
}

DataMove adoptLegacyData(const std::wstring& legacy, const std::wstring& target) {
  if (!directoryExists(legacy)) return DataMove::None;
  // Only an app's own folder moves: a folder without the host's own children may be another publisher's shared folder.
  if (!directoryExists(legacy + L"\\cef_cache") && !directoryExists(legacy + L"\\logs")) return DataMove::None;
  // Nothing is ever merged or overwritten: an existing target keeps the older data where it is.
  if (GetFileAttributesW(target.c_str()) != INVALID_FILE_ATTRIBUTES) return DataMove::Conflict;
  const size_t cut = target.find_last_of(L"\\/");
  if (cut != std::wstring::npos) SHCreateDirectoryExW(nullptr, target.substr(0, cut).c_str(), nullptr);
  // One rename of the folder: it either happens whole or leaves the old folder as it was.
  return MoveFileExW(legacy.c_str(), target.c_str(), 0) ? DataMove::Moved : DataMove::Failed;
}

std::wstring packagedDataDir(const std::wstring& base, const std::wstring& stem, const std::wstring& folder, DataMove* move) {
  const std::wstring legacy = base + L"\\" + stem;
  if (folder.empty()) { if (move) *move = DataMove::None; return legacy; }
  const std::wstring target = base + L"\\" + folder + L"\\" + stem;
  const DataMove result = adoptLegacyData(legacy, target);
  if (move) *move = result;
  // A failed move keeps the app on its old folder, so its saved choices stay in use until a later start can move them.
  return result == DataMove::Failed ? legacy : target;
}

std::wstring dataDir(const std::wstring& packageFolder, DataMove* move) {
  // The panel passes its own folder; a packaged app keeps its logs and cache in <shared folder>\<exe name>.
  if (move) *move = DataMove::None;
  wchar_t given[MAX_PATH] = {};
  const DWORD n = GetEnvironmentVariableW(L"APP_HOST_DATA_DIR", given, MAX_PATH);
  std::wstring dir = L".";
  if (n > 0 && n < MAX_PATH) dir = given;
  else {
    const std::wstring base = localAppData();
    if (!base.empty()) dir = packagedDataDir(base, exeStem(), packageFolder, move);
  }
  SHCreateDirectoryExW(nullptr, dir.c_str(), nullptr);
  return dir;
}

std::wstring logDir(const std::wstring& data) {
  // The panel puts a run's logs in its workspace; its caches stay in the data folder.
  wchar_t given[MAX_PATH] = {};
  const DWORD n = GetEnvironmentVariableW(L"APP_HOST_LOG_DIR", given, MAX_PATH);
  return n > 0 && n < MAX_PATH ? std::wstring(given) : data + L"\\logs";
}

void open(const std::wstring& dir) {
  QueryPerformanceFrequency(&g_freq);
  QueryPerformanceCounter(&g_start);
  SHCreateDirectoryExW(nullptr, dir.c_str(), nullptr);
  std::wstring path = dir + L"\\host.log";
  MoveFileExW(path.c_str(), (path + L".prev").c_str(), MOVEFILE_REPLACE_EXISTING);
  _wfopen_s(&g_file, path.c_str(), L"wb");
}

void close() {
  std::lock_guard<std::mutex> g(g_mutex);
  if (g_file) fclose(g_file);
  g_file = nullptr;
}

void line(const char* fmt, ...) {
  char buf[4096];
  va_list ap;
  va_start(ap, fmt);
  _vsnprintf_s(buf, sizeof(buf), _TRUNCATE, fmt, ap);
  va_end(ap);
  LARGE_INTEGER now;
  QueryPerformanceCounter(&now);
  double t = g_freq.QuadPart ? double(now.QuadPart - g_start.QuadPart) / g_freq.QuadPart : 0.0;
  std::lock_guard<std::mutex> g(g_mutex);
  fprintf(stdout, "%9.3f %s\n", t, buf);
  fflush(stdout);
  if (g_file) {
    fprintf(g_file, "%9.3f %s\n", t, buf);
    fflush(g_file);
  }
}

}  // namespace logx
