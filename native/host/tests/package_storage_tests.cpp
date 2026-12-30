#include "host_config.h"
#include "log.h"

#include <windows.h>
#include <winioctl.h>
#include <cstddef>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <vector>

static bool makeJunction(const std::filesystem::path& junction, const std::filesystem::path& target) {
  const std::wstring substitute = L"\\??\\" + target.wstring();
  const std::wstring display = target.wstring();
  struct JunctionData {
    DWORD tag;
    WORD dataLength, reserved, substituteOffset, substituteLength, printOffset, printLength;
    WCHAR path[1];
  };
  const size_t pathBytes = (substitute.size() + display.size() + 2) * sizeof(WCHAR);
  std::vector<unsigned char> bytes(offsetof(JunctionData, path) + pathBytes);
  auto* data = reinterpret_cast<JunctionData*>(bytes.data());
  data->tag = IO_REPARSE_TAG_MOUNT_POINT;
  data->dataLength = static_cast<WORD>(8 + pathBytes);
  data->substituteLength = static_cast<WORD>(substitute.size() * sizeof(WCHAR));
  data->printOffset = static_cast<WORD>((substitute.size() + 1) * sizeof(WCHAR));
  data->printLength = static_cast<WORD>(display.size() * sizeof(WCHAR));
  std::memcpy(data->path, substitute.c_str(), (substitute.size() + 1) * sizeof(WCHAR));
  std::memcpy(reinterpret_cast<unsigned char*>(data->path) + data->printOffset, display.c_str(), (display.size() + 1) * sizeof(WCHAR));
  if (!CreateDirectoryW(junction.c_str(), nullptr)) return false;
  HANDLE directory = CreateFileW(junction.c_str(), GENERIC_WRITE, 0, nullptr, OPEN_EXISTING,
                                 FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS, nullptr);
  if (directory == INVALID_HANDLE_VALUE) return false;
  DWORD returned = 0;
  const bool created = DeviceIoControl(directory, FSCTL_SET_REPARSE_POINT, bytes.data(), static_cast<DWORD>(bytes.size()), nullptr, 0, &returned, nullptr) != 0;
  CloseHandle(directory);
  return created;
}

int main() {
  int failures = 0;
  const auto check = [&](bool passed, const char* message) {
    if (!passed) { std::fprintf(stderr, "%s\n", message); ++failures; }
  };
  const auto read = [](const char* text) { return hostcfg::readPackageStorage(nlohmann::json::parse(text)); };

  const auto assigned = read(R"({"packageStorage":{"version":1,"domain":"Example Company","packageId":"Showroom"}})");
  check(assigned.present && assigned.valid && assigned.domain == "Example Company" && assigned.packageId == "Showroom", "assigned storage contract");
  const auto unassigned = read(R"({"packageStorage":{"version":1,"domain":null,"packageId":"Showroom"}})");
  check(unassigned.present && unassigned.valid && unassigned.domain.empty(), "unassigned storage contract");
  check(!read(R"({"dataFolder":"Apps"})").present, "legacy contract remains distinct");
  for (const char* text : {
      R"({"packageStorage":{"version":1,"domain":null,"packageId":"hOsT"}})",
      R"({"packageStorage":{"version":1,"domain":"../other","packageId":"Showroom"}})",
      R"({"packageStorage":{"version":1,"domain":null,"packageId":"NUL"}})",
      R"({"packageStorage":{"version":2,"domain":null,"packageId":"Showroom"}})",
      R"({"packageStorage":{"version":1,"packageId":"Showroom"}})",
      R"({"dataFolder":"Apps","packageStorage":{"version":1,"domain":null,"packageId":"Showroom"}})"}) {
    const auto rejected = read(text);
    check(rejected.present && !rejected.valid, "invalid storage contract rejected");
  }
  wchar_t testRoot[1024]{};
  const DWORD length = GetEnvironmentVariableW(L"APP_TEST_ROOT", testRoot, _countof(testRoot));
  if (!length || length >= _countof(testRoot)) {
    std::puts("Owned storage checks skipped: APP_TEST_ROOT is not set");
  } else {
    const auto root = std::filesystem::path(testRoot) / (L"package-storage-" + std::to_wstring(GetCurrentProcessId()));
    const auto local = root / L"Local";
    const auto overrideData = root / L"panel-data", overrideLogs = root / L"panel-logs";
    check(SetEnvironmentVariableW(L"APP_HOST_DATA_DIR", overrideData.c_str()), "set disposable panel data override");
    check(SetEnvironmentVariableW(L"APP_HOST_LOG_DIR", overrideLogs.c_str()), "set disposable panel log override");
    logx::DataMove move = logx::DataMove::None;
    check(logx::dataDir(L"Apps", &move) == overrideData.wstring() && move == logx::DataMove::None, "panel data override retained");
    check(logx::logDir(overrideData.wstring()) == overrideLogs.wstring(), "panel log override retained");
    SetEnvironmentVariableW(L"APP_HOST_DATA_DIR", nullptr);
    SetEnvironmentVariableW(L"APP_HOST_LOG_DIR", nullptr);
    namespace fs = std::filesystem;
    const auto write = [](const fs::path& file, const char* contents) {
      std::ofstream(file, std::ios::binary) << contents;
    };
    const auto readFile = [](const fs::path& file) {
      std::ifstream input(file, std::ios::binary);
      return std::string(std::istreambuf_iterator<char>(input), std::istreambuf_iterator<char>());
    };
    const auto owner = L".app-storage-owner";
    const auto progress = L".backup-in-progress";
    const auto low = root / L"LocalLow";
    const auto localRoot = local / L"Apps";
    const auto assignedRoot = low / L"Example Company";
    const auto backups = [](const fs::path& folder) {
      std::vector<fs::path> result;
      for (const auto& entry : fs::directory_iterator(folder)) {
        if (entry.is_directory() && entry.path().filename().wstring().starts_with(L"backup-")) result.push_back(entry.path());
      }
      return result;
    };
    const auto onlyBackup = [&](const fs::path& folder) {
      const auto found = backups(folder);
      check(found.size() == 1, "first start produces one dated backup");
      return found.size() == 1 ? found.front() : folder / L"missing-backup";
    };
    std::wstring chosen;
    std::string error;
    const auto select = [&](const fs::path& base, const wchar_t* group, const wchar_t* id, bool package = true) {
      return logx::ownedStorageDir(base.wstring(), group, id, &chosen, &error, package);
    };

    fs::create_directories(local / L"Showroom" / L"cef_cache");
    write(local / L"Showroom" / L"cef_cache" / L"settings", "old settings");
    check(select(local, L"Apps", L"Showroom"), "new package storage created");
    check(chosen == (localRoot / L"Showroom").wstring(), "unassigned path");
    check(readFile(localRoot / L"Showroom" / owner) == "app-storage-v1\nApps\nShowroom\n", "new root marked");
    check(select(local, L"apps", L"showroom"), "Windows case variants reuse owned storage");
    check(readFile(local / L"Showroom" / L"cef_cache" / L"settings") == "old settings", "other root unchanged");
    check(select(local, L"Apps", L"Host", false), "standalone host storage created");
    check(chosen == (localRoot / L"Host").wstring(), "standalone path");
    const auto otherLocal = root / L"OtherLocal";
    fs::create_directories(otherLocal / L"Apps" / L"Host" / L"logs");
    check(!select(otherLocal, L"Apps", L"Host", false), "standalone host refuses an unmarked log folder");
    write(otherLocal / L"Apps" / L"Host" / owner, "");
    check(!select(otherLocal, L"Apps", L"Host", false), "standalone host refuses a broken marker beside logs");
    check(backups(otherLocal / L"Apps" / L"Host").empty(), "standalone host does not back up this data");
    fs::create_directories(localRoot / L"Empty");
    check(select(local, L"Apps", L"Empty"), "empty existing folder is claimed");
    check(readFile(localRoot / L"Empty" / owner) == "app-storage-v1\nApps\nEmpty\n" && backups(localRoot / L"Empty").empty(), "empty existing folder does not need a backup");

    const auto unity = assignedRoot / L"Showroom";
    fs::create_directories(unity / L"Saves");
    write(unity / L"Player.log", "Initialize engine version: 2022.3.62f1\n");
    write(unity / L"Saves" / L"profile.json", R"({"level":3})");
    write(unity / owner, "app-storage-v1\nExample Company\nShow");
    check(select(low, L"Example Company", L"Showroom"), "backup request: select the Unity folder and claim it after its contents move");
    check(chosen == unity.wstring(), "assigned path");
    const auto unityBackup = onlyBackup(unity);
    check(unityBackup.filename().wstring().size() == 22 && unityBackup.filename().wstring()[15] == L'-', "dated backup uses yyyyMMdd-HHmmss");
    check(readFile(unityBackup / L"Player.log") == "Initialize engine version: 2022.3.62f1\n", "Unity log bytes preserved");
    check(readFile(unityBackup / L"Saves" / L"profile.json") == R"({"level":3})", "Unity save bytes preserved");
    check(readFile(unityBackup / owner) == "app-storage-v1\nExample Company\nShow", "incomplete prior marker preserved with old files");
    check(!fs::exists(unity / L"Player.log") && !fs::exists(unity / L"Saves") && !fs::exists(unity / progress), "old entries and the transaction note do not remain in the active root");
    check(readFile(unity / owner) == "app-storage-v1\nExample Company\nShowroom\n", "Unity backup root has the complete marker");
    fs::create_directories(unity / L"cef_cache");
    write(unity / L"cef_cache" / L"Preferences", R"({"profile":{"exit_type":"Normal"}})");
    check(select(low, L"Example Company", L"Showroom") && onlyBackup(unity) == unityBackup &&
        readFile(unity / L"cef_cache" / L"Preferences") == R"({"profile":{"exit_type":"Normal"}})", "second start leaves the matching package's new data in place");

    const auto earlier = localRoot / L"EarlierBuild";
    fs::create_directories(earlier / L"cef_cache");
    fs::create_directories(earlier / L"logs");
    write(earlier / L"cef_cache" / L"Preferences", R"({"profile":{"exit_type":"Crashed"}})");
    write(earlier / L"logs" / L"host.log", "    0.000 [host] app-host start\n");
    write(earlier / owner, "");
    check(select(local, L"Apps", L"EarlierBuild"), "backup request: earlier cache and log folders are not reused in place");
    const auto earlierBackup = onlyBackup(earlier);
    check(readFile(earlierBackup / L"cef_cache" / L"Preferences") == R"({"profile":{"exit_type":"Crashed"}})" &&
        readFile(earlierBackup / L"logs" / L"host.log") == "    0.000 [host] app-host start\n" &&
        fs::is_regular_file(earlierBackup / owner) && fs::file_size(earlierBackup / owner) == 0,
        "earlier host data and empty marker backed up unchanged");
    check(!fs::exists(earlier / L"cef_cache") && !fs::exists(earlier / L"logs"), "earlier host data no longer at active paths");

    const auto locked = assignedRoot / L"Locked";
    fs::create_directories(locked);
    write(locked / L"GameSettings.json", R"({"quality":"High"})");
    write(locked / L"Player.log", "Application started\n");
    const HANDLE held = CreateFileW((locked / L"Player.log").c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
                                    OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    check(held != INVALID_HANDLE_VALUE, "hold the Unity log without delete sharing");
    check(!select(low, L"Example Company", L"Locked") && error.find("Could not back up Player.log") != std::string::npos,
          "backup request: real locked log stops startup after the earlier-sorted settings file");
    if (held != INVALID_HANDLE_VALUE) CloseHandle(held);
    check(readFile(locked / L"GameSettings.json") == R"({"quality":"High"})" && readFile(locked / L"Player.log") == "Application started\n" &&
        backups(locked).empty() && !fs::exists(locked / progress) && !fs::exists(locked / owner), "rollback restores original entries without claiming the folder");
    check(select(low, L"Example Company", L"Locked"), "startup can back up the folder once the log is closed");

    const auto foreignTarget = root / L"junction-target";
    fs::create_directories(foreignTarget);
    check(makeJunction(local / L"RedirectedGroup", foreignTarget), "group junction fixture created");
    check(!select(local, L"RedirectedGroup", L"Showroom"), "group junction refused");
    check(makeJunction(localRoot / L"RedirectedPackage", foreignTarget), "package junction fixture created");
    check(!select(local, L"Apps", L"RedirectedPackage"), "package junction refused");
    const auto junction = assignedRoot / L"Junction";
    fs::create_directories(junction / L"Saves");
    write(junction / L"Player.log", "Application started\n");
    check(makeJunction(junction / L"Saves" / L"Redirected", foreignTarget), "nested saves junction fixture created");
    check(!select(low, L"Example Company", L"Junction") && error.find("link") != std::string::npos &&
        readFile(junction / L"Player.log") == "Application started\n" && backups(junction).empty() && !fs::exists(junction / owner),
        "backup request: reject the junction before moving neighboring files");
    check(fs::is_empty(foreignTarget), "junction target unchanged");

    const auto resume = assignedRoot / L"Resume";
    const auto existingBackup = resume / L"backup-20260410-110305";
    fs::create_directories(existingBackup);
    write(existingBackup / L"GameSettings.json", R"({"quality":"High"})");
    write(resume / L"Player.log", "Application started\n");
    write(resume / progress, "M\nbackup-20260410-110305\nGameSettings.json\nPlayer.log\n");
    check(select(low, L"Example Company", L"Resume") && onlyBackup(resume) == existingBackup,
        "backup request: interrupted move completes in its original dated folder");
    check(readFile(existingBackup / L"GameSettings.json") == R"({"quality":"High"})" &&
        readFile(existingBackup / L"Player.log") == "Application started\n" && !fs::exists(resume / L"Player.log") &&
        !fs::exists(resume / progress) && readFile(resume / owner) == "app-storage-v1\nExample Company\nResume\n",
        "restart preserves both entries and completes the marker");

    const auto restoring = localRoot / L"Restoring";
    const auto abortedBackup = restoring / L"backup-20260410-110305";
    fs::create_directories(abortedBackup);
    write(abortedBackup / L"GameSettings.json", R"({"quality":"High"})");
    write(restoring / L"Player.log", "Application started\n");
    write(restoring / progress, "R\nbackup-20260410-110305\nGameSettings.json\nPlayer.log\n");
    check(select(local, L"Apps", L"Restoring") && !fs::exists(abortedBackup) &&
        readFile(onlyBackup(restoring) / L"GameSettings.json") == R"({"quality":"High"})",
        "restart finishes a recorded rollback before making a fresh backup");

    const auto finalizing = localRoot / L"Finalizing";
    const auto finishedBackup = finalizing / L"backup-20260410-110305";
    fs::create_directories(finishedBackup);
    write(finishedBackup / owner, "");
    write(finishedBackup / L"Player.log", "Application started\n");
    write(finalizing / owner, "app-storage-v1\nApps\nFin");
    write(finalizing / progress, "F\nbackup-20260410-110305\n.app-storage-owner\nPlayer.log\n");
    check(select(local, L"Apps", L"Finalizing") && onlyBackup(finalizing) == finishedBackup &&
        readFile(finalizing / owner) == "app-storage-v1\nApps\nFinalizing\n" && !fs::exists(finalizing / progress),
        "restart between moves and marker publication finishes without backing up the backup");

    const auto conflict = localRoot / L"Conflict";
    fs::create_directories(conflict);
    write(conflict / L"Player.log", "Application started\n");
    write(conflict / progress, "M\nbackup-20260410-110305\nPlayer.log\n");
    check(!select(local, L"Apps", L"Conflict") && !fs::exists(conflict / owner) &&
        readFile(conflict / L"Player.log") == "Application started\n", "recovery refuses a missing recorded backup folder");
    fs::create_directories(conflict / L"backup-20260410-110305");
    write(conflict / L"backup-20260410-110305" / L"Player.log", "Application stopped\n");
    check(!select(local, L"Apps", L"Conflict") && readFile(conflict / L"Player.log") == "Application started\n" &&
        readFile(conflict / L"backup-20260410-110305" / L"Player.log") == "Application stopped\n", "recovery never overwrites an entry in either location");

    const auto foreign = localRoot / L"Foreign";
    fs::create_directories(foreign);
    write(foreign / owner, "app-storage-v1\nApps\nAnotherApp\n");
    write(foreign / L"Player.log", "Application started\n");
    check(!select(local, L"Apps", L"Foreign") && backups(foreign).empty() &&
        readFile(foreign / L"Player.log") == "Application started\n", "foreign marker blocks package backup without changing files");
    const auto linked = localRoot / L"Linked";
    fs::create_directories(linked);
    const auto sourceMarker = root / L"linked-marker";
    write(sourceMarker, "app-storage-v1\nApps\nLinked\n");
    check(CreateHardLinkW((linked / owner).c_str(), sourceMarker.c_str(), nullptr), "hard-linked marker fixture");
    check(!select(local, L"Apps", L"Linked"), "hard-linked marker refused");
    write(local / L"NotDirectory", "file");
    check(!select(local, L"NotDirectory", L"Showroom"), "non-directory group refused");
    check(!select(local, L"..", L"Showroom"), "unsafe group refused");
  }
  std::printf("package storage: %s\n", failures ? "FAILED" : "passed");
  return failures ? 1 : 0;
}
