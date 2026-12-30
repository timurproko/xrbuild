#include "host_config.h"
#include "log.h"

#include <windows.h>
#include <winioctl.h>
#include <cstddef>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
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
    std::filesystem::create_directories(local / L"Showroom" / L"cef_cache");
    std::ofstream(local / L"Showroom" / L"cef_cache" / L"settings") << "old settings";
    std::filesystem::create_directories(local / L"Apps" / L"Existing");
    std::ofstream(local / L"Apps" / L"Existing" / L"foreign") << "foreign data";
    std::wstring chosen;
    std::string error;
    check(logx::ownedStorageDir(local.wstring(), L"Apps", L"Showroom", &chosen, &error), "new storage created");
    check(chosen == (local / L"Apps" / L"Showroom").wstring(), "unassigned path");
    check(std::filesystem::is_regular_file(local / L"Apps" / L"Showroom" / L".app-storage-owner"), "new root marked");
    check(logx::ownedStorageDir(local.wstring(), L"Apps", L"Showroom", &chosen, &error), "marked storage reused");
    check(logx::ownedStorageDir(local.wstring(), L"apps", L"showroom", &chosen, &error), "Windows case variants reuse owned storage");
    check(logx::ownedStorageDir(local.wstring(), L"Apps", L"Host", &chosen, &error), "standalone host storage created");
    check(chosen == (local / L"Apps" / L"Host").wstring(), "standalone host path");
    check(!logx::ownedStorageDir(local.wstring(), L"Apps", L"Existing", &chosen, &error), "unmarked existing storage refused");
    check(!std::filesystem::exists(local / L"Apps" / L"Existing" / L".app-storage-owner"), "foreign root not marked");
    std::filesystem::create_directories(local / L"Apps" / L"Empty");
    check(logx::ownedStorageDir(local.wstring(), L"Apps", L"Empty", &chosen, &error), "approved recovery claims an empty folder");
    check(std::filesystem::is_regular_file(local / L"Apps" / L"Empty" / L".app-storage-owner"), "recovered empty root marked");
    std::filesystem::create_directories(local / L"Apps" / L"Interrupted");
    std::ofstream(local / L"Apps" / L"Interrupted" / L".app-storage-owner", std::ios::binary) << "app-storage-v1\nApps\nInter";
    check(logx::ownedStorageDir(local.wstring(), L"Apps", L"Interrupted", &chosen, &error), "approved recovery repairs a truncated marker");
    std::filesystem::create_directories(local / L"Apps" / L"InterruptedEmpty");
    std::ofstream(local / L"Apps" / L"InterruptedEmpty" / L".app-storage-owner");
    check(logx::ownedStorageDir(local.wstring(), L"Apps", L"InterruptedEmpty", &chosen, &error), "approved recovery repairs an empty marker");
    std::filesystem::create_directories(local / L"Apps" / L"Legacy" / L"cef_cache");
    std::ofstream(local / L"Apps" / L"Legacy" / L"cef_cache" / L"settings") << "earlier settings";
    check(logx::ownedStorageDir(local.wstring(), L"Apps", L"Legacy", &chosen, &error, true), "approved upgrade reuses an existing app cache");
    std::ifstream legacy(local / L"Apps" / L"Legacy" / L"cef_cache" / L"settings");
    std::string legacyValue; std::getline(legacy, legacyValue);
    check(legacyValue == "earlier settings", "upgrade leaves earlier settings intact");
    std::filesystem::create_directories(local / L"Apps" / L"InterruptedLegacy" / L"cef_cache");
    std::ofstream(local / L"Apps" / L"InterruptedLegacy" / L"cef_cache" / L"settings") << "earlier settings";
    std::ofstream(local / L"Apps" / L"InterruptedLegacy" / L".app-storage-owner");
    check(logx::ownedStorageDir(local.wstring(), L"Apps", L"InterruptedLegacy", &chosen, &error, true), "approved recovery repairs marker beside legacy cache");
    std::ifstream recoveredLegacy(local / L"Apps" / L"InterruptedLegacy" / L"cef_cache" / L"settings");
    std::string recoveredLegacyValue; std::getline(recoveredLegacy, recoveredLegacyValue);
    check(recoveredLegacyValue == "earlier settings", "marker recovery preserves legacy cache");
    std::filesystem::create_directories(local / L"Apps" / L"Logged" / L"logs");
    check(logx::ownedStorageDir(local.wstring(), L"Apps", L"Logged", &chosen, &error, true), "approved upgrade reuses an existing app log folder");
    std::filesystem::create_directories(local / L"Apps" / L"PartialForeign");
    std::ofstream(local / L"Apps" / L"PartialForeign" / L".app-storage-owner", std::ios::binary) << "app-storage-v1\nApps\nPartial";
    std::ofstream(local / L"Apps" / L"PartialForeign" / L"foreign") << "keep";
    check(!logx::ownedStorageDir(local.wstring(), L"Apps", L"PartialForeign", &chosen, &error), "partial marker with other data refused");
    const auto otherLocal = root / L"OtherLocal";
    std::filesystem::create_directories(otherLocal / L"Apps" / L"Host" / L"logs");
    check(!logx::ownedStorageDir(otherLocal.wstring(), L"Apps", L"Host", &chosen, &error, true), "reserved host never adopts a legacy log folder");
    std::ofstream(otherLocal / L"Apps" / L"Host" / L".app-storage-owner");
    check(!logx::ownedStorageDir(otherLocal.wstring(), L"Apps", L"Host", &chosen, &error, true), "reserved host refuses a broken marker beside logs");
    std::filesystem::create_directories(local / L"Apps" / L"Intruder" / L"cef_cache");
    std::ofstream(local / L"Apps" / L"Intruder" / L".app-storage-owner", std::ios::binary) << "app-storage-v1\nApps\nAnotherApp\n";
    check(!logx::ownedStorageDir(local.wstring(), L"Apps", L"Intruder", &chosen, &error, true), "mismatched owner refused even beside cache");
    std::filesystem::create_directories(local / L"Apps" / L"Linked");
    const auto sourceMarker = root / L"linked-marker";
    std::ofstream(sourceMarker, std::ios::binary) << "app-storage-v1\nApps\nLinked\n";
    const auto linkedMarker = local / L"Apps" / L"Linked" / L".app-storage-owner";
    check(CreateHardLinkW(linkedMarker.c_str(), sourceMarker.c_str(), nullptr), "hard-linked marker fixture");
    check(!logx::ownedStorageDir(local.wstring(), L"Apps", L"Linked", &chosen, &error), "hard-linked marker refused");
    std::ofstream(local / L"NotDirectory") << "file";
    check(!logx::ownedStorageDir(local.wstring(), L"NotDirectory", L"Showroom", &chosen, &error), "non-directory group refused");
    check(!logx::ownedStorageDir(local.wstring(), L"..", L"Showroom", &chosen, &error), "unsafe group refused");
    const auto foreignTarget = root / L"junction-target";
    std::filesystem::create_directories(foreignTarget);
    check(makeJunction(local / L"RedirectedGroup", foreignTarget), "group junction fixture created");
    check(!logx::ownedStorageDir(local.wstring(), L"RedirectedGroup", L"Showroom", &chosen, &error), "group junction refused");
    check(makeJunction(local / L"Apps" / L"RedirectedPackage", foreignTarget), "package junction fixture created");
    check(!logx::ownedStorageDir(local.wstring(), L"Apps", L"RedirectedPackage", &chosen, &error), "package junction refused");
    check(std::filesystem::is_empty(foreignTarget), "junction target unchanged");
    const auto low = root / L"LocalLow";
    std::filesystem::create_directories(low / L"Apps" / L"OtherApp" / L"logs");
    check(!logx::ownedStorageDir(low.wstring(), L"Apps", L"OtherApp", &chosen, &error, false, true), "assigned Apps domain does not adopt an unmarked host log folder");
    std::filesystem::create_directories(low / L"Example Company" / L"InterruptedApp");
    std::ofstream(low / L"Example Company" / L"InterruptedApp" / L"Player.log") << "earlier player log";
    std::ofstream(low / L"Example Company" / L"InterruptedApp" / L".app-storage-owner");
    check(logx::ownedStorageDir(low.wstring(), L"Example Company", L"InterruptedApp", &chosen, &error, false, true), "approved recovery repairs marker beside player log");
    std::ifstream recoveredPlayer(low / L"Example Company" / L"InterruptedApp" / L"Player.log");
    std::string recoveredPlayerValue; std::getline(recoveredPlayer, recoveredPlayerValue);
    check(recoveredPlayerValue == "earlier player log", "marker recovery preserves player log");
    std::filesystem::create_directories(low / L"Example Company" / L"ExistingApp");
    std::ofstream(low / L"Example Company" / L"ExistingApp" / L"Player.log") << "Unity player log";
    std::ofstream(low / L"Example Company" / L"ExistingApp" / L"saved-data") << "Unity settings";
    check(logx::ownedStorageDir(low.wstring(), L"Example Company", L"ExistingApp", &chosen, &error, false, true), "approved Unity same-root upgrade");
    std::ifstream unity(low / L"Example Company" / L"ExistingApp" / L"saved-data");
    std::string unityValue; std::getline(unity, unityValue);
    check(unityValue == "Unity settings", "Unity saved data left unchanged");
    check(std::filesystem::is_regular_file(low / L"Example Company" / L"ExistingApp" / L".app-storage-owner"), "Unity root marked");
    check(logx::ownedStorageDir(low.wstring(), L"Example Company", L"Showroom", &chosen, &error), "assigned storage created");
    check(chosen == (low / L"Example Company" / L"Showroom").wstring(), "assigned path");
    std::ifstream foreign(local / L"Apps" / L"Existing" / L"foreign");
    std::string value;
    std::getline(foreign, value);
    check(value == "foreign data", "foreign data unchanged");
    std::ifstream old(local / L"Showroom" / L"cef_cache" / L"settings");
    std::getline(old, value);
    check(value == "old settings", "old root unchanged");
  }
  std::printf("package storage: %s\n", failures ? "FAILED" : "passed");
  return failures ? 1 : 0;
}
