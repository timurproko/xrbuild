#include <windows.h>
#include <winhttp.h>
#include <bcrypt.h>
#include "packaged_mesh.h"
#include <filesystem>
#include <fstream>
#include <iostream>
#include <thread>
#include <cassert>
using nlohmann::json;
namespace fs = std::filesystem;
void require(bool value, const char* text) { if (!value) throw std::runtime_error(text); }
bool readAll(void* p, DWORD n) { auto b = static_cast<char*>(p); while (n) { DWORD count; if (!ReadFile(GetStdHandle(STD_INPUT_HANDLE), b, n, &count, nullptr) || !count) return false; b += count; n -= count; } return true; }
void packet(json j, const std::vector<char>& payload = {}) { const auto s = j.dump(); uint32_t h[]{0x314d5258, uint32_t(s.size()), uint32_t(payload.size())}; DWORD n; WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), h, 12, &n, nullptr); WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), s.data(), DWORD(s.size()), &n, nullptr); if (!payload.empty()) WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), payload.data(), DWORD(payload.size()), &n, nullptr); }
std::string hash(const fs::path& path) {
  std::ifstream stream(path, std::ios::binary); std::string bytes((std::istreambuf_iterator<char>(stream)), {});
  BCRYPT_ALG_HANDLE alg; unsigned char digest[32]; BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0); BCryptHash(alg, nullptr, 0, reinterpret_cast<PUCHAR>(bytes.data()), ULONG(bytes.size()), digest, 32); BCryptCloseAlgorithmProvider(alg, 0);
  std::string result; const char* hex = "0123456789abcdef"; for (auto b : digest) { result += hex[b >> 4]; result += hex[b & 15]; } return result;
}
std::string request(const json& descriptor, const wchar_t* route, const json& body, int* status = nullptr) {
  const auto url = descriptor.at("url").get<std::string>(); const int port = std::stoi(url.substr(url.rfind(':') + 1));
  const auto session = WinHttpOpen(L"mesh-test", WINHTTP_ACCESS_TYPE_NO_PROXY, nullptr, nullptr, 0); WinHttpSetTimeouts(session, 2000, 2000, 2000, 2000);
  const auto connection = WinHttpConnect(session, L"127.0.0.1", INTERNET_PORT(port), 0), request = WinHttpOpenRequest(connection, L"POST", route, nullptr, nullptr, nullptr, 0);
  const auto token = descriptor.at("token").get<std::string>(); const std::wstring headers = L"Origin: https://app.local\r\nContent-Type: application/json\r\nAuthorization: Bearer " + std::wstring(token.begin(), token.end()); const auto data = body.dump();
  if (!WinHttpSendRequest(request, headers.c_str(), DWORD(-1), (void*)data.data(), DWORD(data.size()), DWORD(data.size()), 0) || !WinHttpReceiveResponse(request, nullptr)) { std::wcerr << route << L" WinHTTP " << GetLastError() << L'\n'; throw std::runtime_error("HTTP exchange failed"); }
  DWORD code = 0, size = sizeof(code); WinHttpQueryHeaders(request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, nullptr, &code, &size, nullptr); if (status) *status = code;
  std::string result; char buffer[4096]; DWORD count; while (WinHttpReadData(request, buffer, sizeof(buffer), &count) && count) result.append(buffer, count);
  WinHttpCloseHandle(request); WinHttpCloseHandle(connection); WinHttpCloseHandle(session); return result;
}
int worker() {
  // A descendant that ignores EOF must also be drained by the supervisor.
  wchar_t exe[32768]; GetModuleFileNameW(nullptr, exe, 32768); std::wstring command = L"\"" + std::wstring(exe) + L"\" --grandchild"; STARTUPINFOW si{sizeof(si)}; PROCESS_INFORMATION child{};
  if (CreateProcessW(exe, command.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &child)) { CloseHandle(child.hThread); CloseHandle(child.hProcess); }
  json start;
  while (true) {
    uint32_t h[3]; if (!readAll(h, 12)) { Sleep(INFINITE); return 0; }
    std::string bytes(h[1], '\0'); if (!readAll(bytes.data(), h[1])) return 2; auto j = json::parse(bytes);
    if (j["type"] == "start") { start = j; start["type"] = "ready"; packet(start); }
    else if (j["type"] == "stop") { Sleep(INFINITE); return 0; }
    else if (j["type"] == "frame") {
      json result{{"type", "result"}, {"version", start["version"]}, {"runId", start["runId"]}, {"settingsGeneration", 1}, {"epoch", j["epoch"]}, {"sequence", j["sequence"]}, {"revision", j["revision"]}, {"meshes", json::array({{{"id", 1}, {"topology", "triangle"}, {"vertices", 3}, {"indices", 3}, {"normals", false}}})}};
      const float vertices[]{0,0,0, .01f,0,0, 0,.01f,0}; const uint32_t indices[]{0,1,2}; std::vector<char> payload(sizeof(vertices) + sizeof(indices)); memcpy(payload.data(), vertices, sizeof(vertices)); memcpy(payload.data() + sizeof(vertices), indices, sizeof(indices)); packet(result, payload);
    }
  }
}
#ifdef MESH_FIXTURE_ONLY
int wmain(int argc, wchar_t** argv) {
  if (argc > 1 && std::wstring(argv[1]) == L"--grandchild") { Sleep(INFINITE); return 0; }
  return worker();
}
#else
int wmain(int argc, wchar_t** argv) {
  if (argc > 1 && std::wstring(argv[1]) == L"--worker") return worker();
  if (argc > 1 && std::wstring(argv[1]) == L"--grandchild") { Sleep(INFINITE); return 0; }
  try {
    require(argc == 2, "Pass an external scratch directory");
    const fs::path root = fs::path(argv[1]) / (L"mesh-native-" + std::to_wstring(GetCurrentProcessId())); fs::create_directories(root / "hand-mesh");
    wchar_t exe[32768]; GetModuleFileNameW(nullptr, exe, 32768); fs::copy_file(exe, root / "hand-mesh/worker.exe"); fs::copy_file(fs::path(exe).parent_path() / "mesh-supervisor.exe", root / "mesh-supervisor.exe");
    json manifest{{"version", 1}, {"owner", "workspace:fixture"}, {"id", "surface"}, {"protocolVersion", 2}, {"program", "worker.exe"}, {"cwd", "."}, {"args", {"--worker"}}, {"supervisorSha256", hash(root / "mesh-supervisor.exe")}, {"settingsVersion", 1}, {"settings", {{"quality", 2}}}, {"capabilities", json::array()}, {"preparationTimeoutMs", 1000}, {"files", json::array({{{"file", "worker.exe"}, {"sha256", hash(root / "hand-mesh/worker.exe")}}})}};
    std::ofstream(root / "hand-mesh/mesh.json") << manifest.dump(); const json selection{{"version", 1}, {"manifest", "hand-mesh/mesh.json"}};
    {
      PackagedMesh run; auto descriptor = run.start(root, selection); require(!descriptor.is_null(), "Packaged mesh must start");
      json hello{{"epoch", "fixture-epoch"}, {"protocolVersion", 2}, {"capabilities", json::array()}}; int code;
      auto negotiated = json::parse(request(descriptor, L"/connect", hello, &code)); require(code == 200, "Modern consumer must negotiate");
      for (int i = 0; i < 50 && run.status() != "Ready"; ++i) Sleep(20); require(run.status() == "Ready", "Worker must acknowledge readiness");
      auto bad = descriptor; bad["token"] = std::string(64, '0'); request(bad, L"/frame", {}, &code); require(code == 403, "Bad credentials must fail");
      json points = json::array(); for (int i = 0; i < 21; ++i) points.push_back({0, 0, 0});
      json frame{{"type", "frame"}, {"epoch", "fixture-epoch"}, {"version", 2}, {"runId", negotiated["runId"]}, {"settingsGeneration", 1}, {"sequence", 1}, {"revision", 0}, {"sentMs", 0}, {"sampleMs", 0}, {"hands", json::array({{{"id", 1}, {"handedness", "left"}, {"keypoints", points}}})}};
      const auto result = request(descriptor, L"/frame", frame, &code); require(code == 200 && result.size() > 48, "Worker result must reach app");
      const auto before = GetTickCount64(); require(run.stop(), "Owned tree cleanup must verify"); require(GetTickCount64() - before < 10000 && run.status() == "Stopped", "Uncooperative tree must stop within bounds");
      std::cout << "PASS start, negotiation, authenticated mesh result, forced child/grandchild stop\n";
    }
    for (int i = 0; i < 100; ++i) { std::error_code error; if (fs::remove(root / "hand-mesh/worker.exe", error)) break; Sleep(50); }
    require(!fs::exists(root / "hand-mesh/worker.exe"), "Stopped worker image must be reclaimable"); { PackagedMesh missing; require(!missing.start(root, selection).is_null(), "Gateway must remain available during validation"); for (int i = 0; i < 100 && missing.status().find("Skeleton fallback") != 0; ++i) Sleep(20); require(missing.status().find("Skeleton fallback") == 0, "Missing runtime must have visible reason"); }
    { PackagedMesh traversal; require(traversal.start(root, {{"version", 1}, {"manifest", "../mesh.json"}}).is_null(), "Traversal must fail"); }
    fs::remove_all(root); std::cout << "PASS missing runtime and unsafe selection skeleton fallback\n"; return 0;
  } catch (const std::exception& e) { std::cerr << e.what() << '\n'; return 1; }
}
#endif
