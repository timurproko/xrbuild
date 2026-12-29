#pragma once
#include <string>

// One log for the whole process: every line goes to stdout and to
// <data dir>\logs\host.log (previous run kept as .prev).
namespace logx {
void open(const std::wstring& dir);
void close();
void line(const char* fmt, ...);

// What happened to a packaged app's folder from before the shared data folder.
enum class DataMove { None, Moved, Conflict, Failed };
// A shared folder name is one plain Windows folder name; the panel checks these rules at Build and also refuses the build tool's own folder, a name the shipped host cannot hold.
bool validDataFolder(const std::string& name);
std::wstring executableStem();
// Moves the app's old %LOCALAPPDATA%\<exe name> folder to `target` whole. An existing target (Conflict) or a failed
// rename (Failed) leaves the old folder untouched.
DataMove adoptLegacyData(const std::wstring& legacy, const std::wstring& target);
// <base>\<folder>\<stem>, adopting <base>\<stem> first; no folder: <base>\<stem>. A failed move answers the old folder.
std::wstring packagedDataDir(const std::wstring& base, const std::wstring& stem, const std::wstring& folder, DataMove* move = nullptr);
// APP_HOST_DATA_DIR (the panel's folder), else %LOCALAPPDATA%\<packageFolder>\<exe name>. `packageFolder` is the
// package's checked `dataFolder`, read before anything else in app.json.
std::wstring dataDir(const std::wstring& packageFolder = L"", DataMove* move = nullptr);
// Claims empty folders and permitted legacy folders; rejects mismatched markers and unsafe paths.
bool ownedStorageDir(const std::wstring& base, const std::wstring& group, const std::wstring& id,
                     std::wstring* result, std::string* error, bool allowLegacy = false, bool allowUnity = false);
bool knownStorageDir(bool low, const std::wstring& group, const std::wstring& id,
                     std::wstring* result, std::string* error);
// APP_HOST_LOG_DIR (the panel's per-app folder in its workspace), else <data dir>\logs.
std::wstring logDir(const std::wstring& dataDir);
}  // namespace logx

#define LOGI(...) ::logx::line(__VA_ARGS__)

std::wstring widen(const std::string& s);
std::string narrow(const std::wstring& w);
