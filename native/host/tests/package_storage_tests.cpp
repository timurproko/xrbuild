#include "host_config.h"
#include "log.h"

#include <windows.h>
#include <cstdio>
#include <filesystem>
#include <fstream>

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
    check(!logx::ownedStorageDir(local.wstring(), L"Apps", L"Empty", &chosen, &error), "existing empty unmarked storage refused");
    check(!std::filesystem::exists(local / L"Apps" / L"Empty" / L".app-storage-owner"), "existing empty root not marked");
    std::filesystem::create_directories(local / L"Apps" / L"Intruder");
    std::ofstream(local / L"Apps" / L"Intruder" / L".app-storage-owner") << "foreign owner";
    check(!logx::ownedStorageDir(local.wstring(), L"Apps", L"Intruder", &chosen, &error), "mismatched owner refused");
    std::filesystem::create_directories(local / L"Apps" / L"Linked");
    const auto sourceMarker = root / L"linked-marker";
    std::ofstream(sourceMarker, std::ios::binary) << "app-storage-v1\nApps\nLinked\n";
    const auto linkedMarker = local / L"Apps" / L"Linked" / L".app-storage-owner";
    check(CreateHardLinkW(linkedMarker.c_str(), sourceMarker.c_str(), nullptr), "hard-linked marker fixture");
    check(!logx::ownedStorageDir(local.wstring(), L"Apps", L"Linked", &chosen, &error), "hard-linked marker refused");
    std::ofstream(local / L"NotDirectory") << "file";
    check(!logx::ownedStorageDir(local.wstring(), L"NotDirectory", L"Showroom", &chosen, &error), "non-directory group refused");
    check(!logx::ownedStorageDir(local.wstring(), L"..", L"Showroom", &chosen, &error), "unsafe group refused");
    const auto low = root / L"LocalLow";
    std::filesystem::create_directories(low);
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
