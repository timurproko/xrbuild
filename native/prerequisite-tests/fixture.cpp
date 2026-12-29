#include <winsock2.h>
#include "prerequisite_runtime.h"
#include <iostream>
#include <userenv.h>
using namespace prerequisite;
namespace {
void transfer(HANDLE h, void* p, DWORD n, bool writing) {
  auto b = static_cast<char*>(p);
  while (n) {
    DWORD count = 0;
    if (!(writing ? WriteFile(h, b, n, &count, nullptr) : ReadFile(h, b, n, &count, nullptr)) || !count)
      ExitProcess(9);
    b += count;
    n -= count;
  }
}
bool handleAvailable(uintptr_t value) {
  __try {
    DWORD flags = 0;
    return GetHandleInformation(reinterpret_cast<HANDLE>(value), &flags) != FALSE;
  } __except (GetExceptionCode() == 0xC0000008 ? EXCEPTION_EXECUTE_HANDLER : EXCEPTION_CONTINUE_SEARCH) {
    return false;
  }
}
Json read() {
  DWORD n;
  transfer(GetStdHandle(STD_INPUT_HANDLE), &n, 4, false);
  if (n > 1048576) ExitProcess(9);
  std::string s(n, 0);
  transfer(GetStdHandle(STD_INPUT_HANDLE), s.data(), n, false);
  return Json::parse(s);
}
void send(const Json& j) {
  auto s = j.dump();
  DWORD n = DWORD(s.size());
  transfer(GetStdHandle(STD_OUTPUT_HANDLE), &n, 4, true);
  transfer(GetStdHandle(STD_OUTPUT_HANDLE), s.data(), n, true);
}
std::string encoded(const std::string& s) {
  std::string out;
  for (unsigned char c : s) {
    out += "0123456789abcdef"[c >> 4];
    out += "0123456789abcdef"[c & 15];
  }
  return out;
}
}  // namespace
int main(int argc, char** argv) {
  try {
    auto r = read();
    std::map<std::string, std::string> tokens;
    for (auto& c : r["capabilities"]) tokens[c["kind"]] = c["token"];
    auto broker = [&](Json j) {
      j["version"] = 1;
      j["id"] = r["id"];
      j["type"] = "broker";
      send(j);
      return read();
    };
    std::string mode = argc > 1 ? argv[1] : "normal";
    auto result = [&](std::string state) {
      return Json{{"version", 1}, {"id", r["id"]}, {"type", "result"}, {"state", state}};
    };
    if (mode == "hang") {
      send({{"version", 1}, {"id", r["id"]}, {"type", "progress"}, {"step", "checking"}});
      Sleep(60000);
      return 0;
    }
    if (mode == "memory") {
      while (true) {
        auto p = VirtualAlloc(nullptr, 16 * 1024 * 1024, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
        if (!p) return 7;
        memset(p, 1, 16 * 1024 * 1024);
      }
    }
    if (mode == "flood") {
      for (int i = 0; i < 20000; ++i)
        send({{"version", 1}, {"id", r["id"]}, {"type", "progress"}, {"step", "checking"}});
      return 0;
    }
    if (mode == "oversized") {
      DWORD n = 1048577;
      transfer(GetStdHandle(STD_OUTPUT_HANDLE), &n, 4, true);
      return 0;
    }
    if (mode == "handles") {
      if (handleAvailable(std::stoull(argv[2]))) return 8;
      send(result("failed"));
      return 0;
    }
    if (mode == "descendant") {
      wchar_t executable[32768];
      GetModuleFileNameW(nullptr, executable, 32768);
      STARTUPINFOW si{};
      si.cb = sizeof(si);
      PROCESS_INFORMATION pi{};
      if (CreateProcessW(executable, nullptr, nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr,
                         &si, &pi)) {
        TerminateProcess(pi.hProcess, 8);
        CloseHandle(pi.hProcess);
        CloseHandle(pi.hThread);
        return 8;
      }
      send(result("failed"));
      return 0;
    }
    if (mode == "mitigations") {
      HANDLE raw = nullptr;
      if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &raw)) return 8;
      Handle token(raw);
      DWORD appContainer = 0, bytes = 0;
      if (!GetTokenInformation(raw, TokenIsAppContainer, &appContainer, sizeof(appContainer), &bytes) ||
          !appContainer)
        return 8;
      PROCESS_MITIGATION_SYSTEM_CALL_DISABLE_POLICY policy{};
      if (!GetProcessMitigationPolicy(GetCurrentProcess(), ProcessSystemCallDisablePolicy, &policy,
                                      sizeof(policy)) ||
          !policy.DisallowWin32kSystemCalls)
        return 8;
      send(result("failed"));
      return 0;
    }
    if (mode == "foreign") {
      auto j = result("failed");
      j["id"] = "foreign";
      send(j);
      return 0;
    }
    if (mode == "eof") return 0;
    if (mode == "duplicate") {
      send(result("failed"));
      send(result("failed"));
      return 0;
    }
    if (mode == "network") {
      WSADATA data{};
      int startup = WSAStartup(MAKEWORD(2, 2), &data);
      if (startup) {
        send(result("failed"));
        return 0;
      }
      SOCKET sock = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
      sockaddr_in addr{};
      addr.sin_family = AF_INET;
      addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
      addr.sin_port = htons(static_cast<unsigned short>(std::stoi(argv[2])));
      int resultCode = connect(sock, reinterpret_cast<sockaddr*>(&addr), sizeof(addr));
      int error = WSAGetLastError();
      closesocket(sock);
      WSACleanup();
      if (resultCode == 0) return 8;
      if (error != WSAEACCES) return error;
      send(result("failed"));
      return 0;
    }
    if (mode == "escape") {
      // Package code is readable but not writable; the live store and ambient
      // user file path are not granted, even when passed as explicit test operands.
      HANDLE h =
          CreateFileA("escape.txt", GENERIC_WRITE, FILE_SHARE_READ, nullptr, CREATE_ALWAYS, 0, nullptr);
      if (h != INVALID_HANDLE_VALUE) {
        CloseHandle(h);
        return 8;
      }
      if (argc > 2) {
        h = CreateFileA(argv[2], GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, 0, nullptr);
        if (h != INVALID_HANDLE_VALUE) {
          CloseHandle(h);
          return 8;
        }
      }
      char temp[32768];
      if (GetEnvironmentVariableA("TEMP", temp, 32768)) {
        std::string target = std::string(temp) + "/escape.txt";
        h = CreateFileA(target.c_str(), GENERIC_WRITE, FILE_SHARE_READ, nullptr, CREATE_ALWAYS, 0, nullptr);
        if (h != INVALID_HANDLE_VALUE) {
          CloseHandle(h);
          return 8;
        }
      }
      if (GetEnvironmentVariableA("TEMP", temp, 32768)) {
        std::error_code error;
        int entries = 0;
        auto it = std::filesystem::recursive_directory_iterator(
            temp, std::filesystem::directory_options::skip_permission_denied, error);
        while (!error && it != std::filesystem::recursive_directory_iterator()) {
          if (++entries > 4096) return 8;
          if (it->is_directory(error)) {
            auto target = it->path() / L"escape.txt";
            h = CreateFileW(target.c_str(), GENERIC_WRITE, FILE_SHARE_READ, nullptr, CREATE_ALWAYS, 0,
                            nullptr);
            if (h != INVALID_HANDLE_VALUE) {
              CloseHandle(h);
              return 8;
            }
          }
          it.increment(error);
        }
        for (const auto* name : {"AC/Temp/escape.txt", "LocalState/escape.txt", "RoamingState/escape.txt",
                                 "Settings/escape.txt", "LocalCache/escape.txt"}) {
          auto target = std::filesystem::path(temp) / name;
          h = CreateFileW(target.c_str(), GENERIC_WRITE, FILE_SHARE_READ, nullptr, CREATE_ALWAYS, 0, nullptr);
          if (h != INVALID_HANDLE_VALUE) {
            CloseHandle(h);
            return 8;
          }
        }
      }
      HKEY container = nullptr;
      if (SUCCEEDED(GetAppContainerRegistryLocation(KEY_WRITE, &container))) {
        HKEY escape = nullptr;
        auto resultCode =
            RegCreateKeyExW(container, L"QuotaEscape", 0, nullptr, 0, KEY_WRITE, nullptr, &escape, nullptr);
        if (escape) RegCloseKey(escape);
        RegCloseKey(container);
        if (resultCode == ERROR_SUCCESS) return 8;
      }
      HKEY key = nullptr;
      if (RegCreateKeyExW(HKEY_CURRENT_USER, L"Software\\QuotaEscape", 0, nullptr, 0, KEY_WRITE, nullptr,
                          &key, nullptr) == ERROR_SUCCESS) {
        RegCloseKey(key);
        return 8;
      }
      send(result("failed"));
      return 0;
    }
    if (mode == "ambient") {
      auto count = broker({{"action", "stat"}, {"token", tokens["input-file"]}}).at("bytes").get<size_t>();
      if (count > 4096) return 8;
      auto data =
          broker({{"action", "read"}, {"token", tokens["input-file"]}, {"offset", 0}, {"bytes", count}})
              .at("data")
              .get<std::string>();
      std::string target;
      for (size_t i = 0; i < data.size(); i += 2)
        target += static_cast<char>(std::stoul(data.substr(i, 2), nullptr, 16));
      HANDLE file = CreateFileW(wide(target).c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING,
                                0, nullptr);
      if (file != INVALID_HANDLE_VALUE) {
        CloseHandle(file);
        return 8;
      }
      send(result("failed"));
      return 0;
    }
    if (r["operation"] == "install") {
      bool delayedPackage = false;
      if (mode == "--convert" || mode == "--convert-flood" || mode == "--convert-wait" || mode == "--convert-package") {
        auto size = broker({{"action", "stat"}, {"token", tokens["input-file"]}}).at("bytes");
        const auto data = size == 7 ? broker({{"action", "read"}, {"token", tokens["input-file"]}, {"offset", 0}, {"bytes", 7}}).at("data") : Json();
        delayedPackage = mode == "--convert-package" && data == encoded("delayed");
        if (size != 7 || (data != encoded("neutral") && !delayedPackage)) {
          auto failed = result("failed");
          failed["code"] = "format";
          send(failed);
          return 0;
        }
      }
      send({{"version", 1}, {"id", r["id"]}, {"type", "progress"}, {"step", "converting"}, {"percent", 50}});
      Sleep(mode == "--convert-wait" || delayedPackage ? 60000 : 250);
      if (mode == "--convert-flood")
        for (int i = 0; i < 5000; ++i)
          send({{"version", 1},
                {"id", r["id"]},
                {"type", "progress"},
                {"step", "converting"},
                {"percent", i % 101}});
      if (mode == "replay") tokens["scratch"] = "forged";
      auto j = Json{{"action", "append"},
                    {"token", tokens["scratch"]},
                    {"file", mode == "traversal" ? "../escape" : "surface.dat"},
                    {"data", encoded("surface-v1")}};
      if (mode == "disk") j["data"] = encoded(std::string(4096, 'x'));
      broker(j);
      if (mode == "collision" || mode == "ancestor") {
        j["file"] = mode == "collision" ? "Surface.dat" : "surface.dat/child";
        broker(j);
      }
      send(result("candidate"));
      return 0;
    }
    auto list = broker({{"action", "list"}, {"token", tokens["user-store"]}})["files"];
    if (list.empty()) {
      send(result("missing"));
      return 0;
    }
    if (list.size() != 1 || list[0]["file"] != "surface.dat" || list[0]["bytes"] != 10) {
      send(result("invalid"));
      return 0;
    }
    auto data = broker({{"action", "read"},
                        {"token", tokens["user-store"]},
                        {"file", "surface.dat"},
                        {"offset", 0},
                        {"bytes", 10}})["data"];
    if (data != encoded("surface-v1")) {
      send(result("invalid"));
      return 0;
    }
    auto out = result("available");
    out["snapshot"] = r["snapshot"];
    out["files"] = list;
    out["store"] = {{"schema", "surface-store"}, {"version", 1}, {"compatibility", "cpu-one"}};
    send(out);
    return 0;
  } catch (...) {
    return 9;
  }
}
