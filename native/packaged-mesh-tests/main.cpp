#include <windows.h>
#include <winhttp.h>
#include <bcrypt.h>
#include "packaged_mesh.h"
#include "verified_runtime.h"
#include "prerequisite_lifecycle.h"
#include <filesystem>
#include <fstream>
#include <iostream>
#include <thread>
#include <cassert>
#include <atomic>
#include <functional>
#include <psapi.h>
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
std::string request(const json& descriptor, const wchar_t* route, const json& body, int* status = nullptr, json* meshState = nullptr) {
  const auto url = descriptor.at("url").get<std::string>(); const int port = std::stoi(url.substr(url.rfind(':') + 1));
  const auto session = WinHttpOpen(L"mesh-test", WINHTTP_ACCESS_TYPE_NO_PROXY, nullptr, nullptr, 0); WinHttpSetTimeouts(session, 2000, 2000, 2000, 2000);
  const auto connection = WinHttpConnect(session, L"127.0.0.1", INTERNET_PORT(port), 0), request = WinHttpOpenRequest(connection, L"POST", route, nullptr, nullptr, nullptr, 0);
  const auto token = descriptor.at("token").get<std::string>(); const std::wstring headers = L"Origin: https://app.local\r\nContent-Type: application/json\r\nAuthorization: Bearer " + std::wstring(token.begin(), token.end()); const auto data = body.dump();
  if (!WinHttpSendRequest(request, headers.c_str(), DWORD(-1), (void*)data.data(), DWORD(data.size()), DWORD(data.size()), 0) || !WinHttpReceiveResponse(request, nullptr)) { std::wcerr << route << L" WinHTTP " << GetLastError() << L'\n'; throw std::runtime_error("HTTP exchange failed"); }
  DWORD code = 0, size = sizeof(code); WinHttpQueryHeaders(request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, nullptr, &code, &size, nullptr); if (status) *status = code;
  if (meshState) {
    DWORD bytes = 0;
    WinHttpQueryHeaders(request, WINHTTP_QUERY_CUSTOM, L"x-app-mesh-state", nullptr, &bytes, WINHTTP_NO_HEADER_INDEX);
    require(GetLastError() == ERROR_INSUFFICIENT_BUFFER, "Current SDK drawing-state header must be exposed");
    std::vector<wchar_t> header(bytes / sizeof(wchar_t));
    require(WinHttpQueryHeaders(request, WINHTTP_QUERY_CUSTOM, L"x-app-mesh-state", header.data(), &bytes, WINHTTP_NO_HEADER_INDEX), "Drawing-state header must be readable");
    const std::wstring value(header.data()); *meshState = json::parse(value);
  }
  std::string result; char buffer[4096]; DWORD count; while (WinHttpReadData(request, buffer, sizeof(buffer), &count) && count) result.append(buffer, count);
  WinHttpCloseHandle(request); WinHttpCloseHandle(connection); WinHttpCloseHandle(session); return result;
}
std::wstring releaseName(const json& start) {
  const auto id = start.at("runId").get<std::string>();
  return L"Local\\mesh-fixture-release-" + std::wstring(id.begin(), id.end());
}
// fallingProgress: one report at 0.6 (models), then 0.2 (assets) for ever; the page's bar must not follow it back.
int worker(bool slowReady = false, bool badReady = false, bool endlessProgress = false, bool dropPrerequisite = false, bool fallingProgress = false) {
  // A descendant that ignores EOF must also be drained by the supervisor.
  wchar_t exe[32768]; GetModuleFileNameW(nullptr, exe, 32768); std::wstring command = L"\"" + std::wstring(exe) + L"\" --grandchild"; STARTUPINFOW si{sizeof(si)}; PROCESS_INFORMATION child{};
  if (CreateProcessW(exe, command.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &child)) { CloseHandle(child.hThread); CloseHandle(child.hProcess); }
  json start;
  while (true) {
    uint32_t h[3]; if (!readAll(h, 12)) { Sleep(INFINITE); return 0; }
    std::string bytes(h[1], '\0'); if (!readAll(bytes.data(), h[1])) return 2; auto j = json::parse(bytes);
    if (j["type"] == "start") { if (slowReady) Sleep(500); start = j;
      if (endlessProgress) { start["type"] = "preparing"; start["progress"] = 0.5; start["step"] = "models"; while (true) { packet(start); Sleep(20); } }
      if (fallingProgress) { start["type"] = "preparing"; start["progress"] = 0.6; start["step"] = "models"; packet(start); start["progress"] = 0.2; start["step"] = "assets"; while (true) { packet(start); Sleep(20); } }
      start["type"] = "ready"; if (dropPrerequisite) start.erase("prerequisite"); if (badReady) start["version"] = "corrupt"; packet(start); }
    else if (j["type"] == "stop") { Sleep(INFINITE); return 0; }
    else if (j["type"] == "frame") {
      Sleep(start.at("settings").value("delayMs", 0));
      if (j.value("revision", 0) == 7) {
        // The native test releases this exact run after replacing its page, not after a timing guess.
        const auto release = OpenEventW(SYNCHRONIZE, FALSE, releaseName(start).c_str());
        if (release) { WaitForSingleObject(release, 1500); CloseHandle(release); }
      }
      std::string topology = "triangle";
      if (!j["hands"].empty()) {
        if (j["hands"][0].contains("jointFrames")) topology += "-frames";
        if (j["hands"][0].contains("thumbRestFrame")) topology += "-thumb-rest";
      }
      json result{{"type", "result"}, {"version", start["version"]}, {"runId", start["runId"]}, {"settingsGeneration", 1}, {"epoch", j["epoch"]}, {"sequence", j["sequence"]}, {"revision", j["revision"]}, {"meshes", json::array({{{"id", 1}, {"topology", topology}, {"vertices", 3}, {"indices", 3}, {"normals", false}}})}};
      const float vertices[]{0,0,0, .01f,0,0, 0,.01f,0}; const uint32_t indices[]{0,1,2}; std::vector<char> payload(sizeof(vertices) + sizeof(indices)); memcpy(payload.data(), vertices, sizeof(vertices)); memcpy(payload.data() + sizeof(vertices), indices, sizeof(indices)); packet(result, payload);
    }
  }
}
#if defined(PACKAGED_MESH_TESTING) && !defined(MESH_FIXTURE_ONLY)
#include "launch_tests.h"
#include "timing_tests.h"
#include "sdk_fixture.h"
#include "linked_install_tests.h"
#include "archive_install_tests.h"
#endif
#ifndef MESH_FIXTURE_ONLY
void waitReady(PackagedMesh& run, const json& descriptor, const json& hello) {
  const auto began = GetTickCount64(), end = began + 15000;
  while (true) {
    const auto status = run.status();
    if (status == "Ready") break;
    if (status != "Verifying" && status != "Preparing" && status != "AwaitingPrerequisite") throw std::runtime_error("Startup failed: " + status + " " + run.measurements().dump());
    require(GetTickCount64() < end, "Cold startup smoke has a finite overall deadline");
    int code; request(descriptor, L"/connect", hello, &code); require(code == 200, "Cold startup consumer must heartbeat"); Sleep(50);
  }
  std::cout << "cold startup Ready wallMs=" << GetTickCount64() - began << ' ' << run.measurements().dump() << '\n';
}
void waitFailure(PackagedMesh& run, const json& descriptor) {
  const auto end = GetTickCount64() + 15000;
  while (run.status().find("Skeleton fallback") != 0) {
    require(GetTickCount64() < end, "Failure smoke has a finite overall deadline");
    int code; request(descriptor, L"/connect", {{"epoch", "failure-page"}, {"protocolVersion", 2}}, &code);
    require(code == 200, "Failure smoke consumer must heartbeat"); Sleep(50);
  }
}
#endif
#ifdef MESH_FIXTURE_ONLY
int wmain(int argc, wchar_t** argv) {
  if (argc > 1 && std::wstring(argv[1]) == L"--grandchild") { Sleep(INFINITE); return 0; }
  if (argc > 1 && std::wstring(argv[1]) == L"--drop-prerequisite") return worker(false, false, false, true);
  if (argc > 1 && std::wstring(argv[1]) == L"--slow-worker") return worker(true);
  if (argc > 1 && std::wstring(argv[1]) == L"--bad-ready") return worker(false, true);
  if (argc > 1 && std::wstring(argv[1]) == L"--endless-progress") return worker(false, false, true);
  if (argc > 1 && std::wstring(argv[1]) == L"--falling-progress") return worker(false, false, false, false, true);
  return worker();
}
#else
int wmain(int argc, wchar_t** argv) {
  if (argc > 1 && std::wstring(argv[1]) == L"--worker") return worker();
  if (argc > 1 && std::wstring(argv[1]) == L"--slow-worker") return worker(true);
  if (argc > 1 && std::wstring(argv[1]) == L"--bad-ready") return worker(false, true);
  if (argc > 1 && std::wstring(argv[1]) == L"--endless-progress") return worker(false, false, true);
  if (argc > 1 && std::wstring(argv[1]) == L"--falling-progress") return worker(false, false, false, false, true);
  if (argc > 1 && std::wstring(argv[1]) == L"--grandchild") { Sleep(INFINITE); return 0; }
  try {
    if (argc == 3 && std::wstring(argv[1]) == L"--inventory-benchmark") {
      PackagedMesh run; const auto descriptor = run.start(argv[2], {{"version", 1}, {"manifest", "hand-mesh/mesh.json"}});
      require(!descriptor.is_null(), "Benchmark manifest must be valid");
      const auto began = GetTickCount64();
      while (run.status() == "Verifying" || run.status() == "Preparing") {
        int code; request(descriptor, L"/connect", {{"epoch", "benchmark"}, {"protocolVersion", 2}, {"stateCapabilities", {"verification-phase-v1"}}}, &code);
        require(code == 200, "Benchmark consumer heartbeat must work during hashing");
        require(GetTickCount64() - began < 365000, "Benchmark must have a finite bound"); Sleep(100);
      }
      require(run.status() == "Ready", run.status().c_str());
      auto metrics = run.measurements(); PROCESS_MEMORY_COUNTERS memory{}; memory.cb = sizeof(memory);
      if (K32GetProcessMemoryInfo(GetCurrentProcess(), &memory, sizeof(memory))) metrics["peakWorkingSetBytes"] = memory.PeakWorkingSetSize;
      require(run.stop(), "Benchmark owned tree must drain"); std::cout << metrics.dump() << '\n'; return 0;
    }
#ifdef PACKAGED_MESH_TESTING
    if (argc == 3 && std::wstring(argv[1]) == L"--sdk-launch") {
      wchar_t exe[32768]; GetModuleFileNameW(nullptr, exe, 32768);
      sdkLaunchFixture(fs::path(argv[2]) / (L"mesh-sdk-" + std::to_wstring(GetCurrentProcessId())), fs::path(exe).parent_path()); return 0;
    }
    if (argc == 3 && std::wstring(argv[1]) == L"--linked-tests") {
      wchar_t exe[32768]; GetModuleFileNameW(nullptr, exe, 32768);
      linkedInstallTests(fs::path(argv[2]) / (L"L" + std::to_wstring(GetCurrentProcessId())), fs::path(exe).parent_path()); return 0;
    }
    if (argc == 3 && std::wstring(argv[1]) == L"--archive-tests") {
      wchar_t exe[32768]; GetModuleFileNameW(nullptr, exe, 32768);
      archiveInstallTests(fs::path(argv[2]) / (L"A" + std::to_wstring(GetCurrentProcessId())), fs::path(exe).parent_path()); return 0;
    }
    if (argc == 5 && std::wstring(argv[1]) == L"--archive-benchmark") {
      wchar_t exe[32768]; GetModuleFileNameW(nullptr, exe, 32768);
      archiveBenchmark(fs::path(argv[2]) / (L"B" + std::to_wstring(GetCurrentProcessId())), fs::path(exe).parent_path(), size_t(std::stoull(argv[3])), std::stoull(argv[4])); return 0;
    }
    if (argc == 3 && std::wstring(argv[1]) == L"--launch-tests") {
      wchar_t exe[32768]; GetModuleFileNameW(nullptr, exe, 32768);
      launchTests(fs::path(argv[2]) / (L"mesh-launch-" + std::to_wstring(GetCurrentProcessId())), fs::path(exe).parent_path());
      timingTests(fs::path(argv[2]) / (L"mesh-timing-" + std::to_wstring(GetCurrentProcessId())), fs::path(exe).parent_path()); return 0;
    }
#endif
    const bool jointFramesOnly = argc == 2 && std::wstring(argv[1]) == L"--joint-frame-tests";
    require(argc == 2, "Pass an external scratch directory or use --joint-frame-tests under the test runner");
    fs::path scratch = argv[1];
    if (jointFramesOnly) {
      wchar_t ownedRoot[MAX_PATH];
      const auto length = GetEnvironmentVariableW(L"XRB_TEST_ROOT", ownedRoot, MAX_PATH);
      require(length && length < MAX_PATH && GetEnvironmentVariableW(L"XRB_TEST_RUN", nullptr, 0), "Run --joint-frame-tests under the scratch-owning test runner");
      scratch = ownedRoot;
    }
    const fs::path root = scratch / (L"mesh-native-" + std::to_wstring(GetCurrentProcessId())); fs::create_directories(root / "hand-mesh");
    wchar_t exe[32768]; GetModuleFileNameW(nullptr, exe, 32768);
    // Launch the purpose-built processor, not this increasingly large test runner.
    // Cold smoke gets a finite launch allowance; injected-clock policy tests keep 1 s.
    const auto fixtureWorker = fs::path(exe).parent_path() / "mesh-fixture.exe";
    fs::copy_file(fixtureWorker, root / "hand-mesh/worker.exe"); fs::copy_file(fs::path(exe).parent_path() / "mesh-supervisor.exe", root / "mesh-supervisor.exe");
    json manifest{{"version", 1}, {"owner", "workspace:fixture"}, {"id", "surface"}, {"protocolVersion", 2}, {"program", "worker.exe"}, {"cwd", "."}, {"args", {"--worker"}}, {"supervisorSha256", hash(root / "mesh-supervisor.exe")}, {"settingsVersion", 1}, {"settings", {{"quality", 2}}}, {"capabilities", json::array()}, {"preparationTimeoutMs", 1000}, {"files", json::array({{{"file", "worker.exe"}, {"sha256", hash(root / "hand-mesh/worker.exe")}}})}};
    auto smoke = manifest; smoke["preparationTimeoutMs"] = 10000;
    std::ofstream(root / "hand-mesh/mesh.json") << smoke.dump(); const json selection{{"version", 1}, {"manifest", "hand-mesh/mesh.json"}};
    const auto testJointFrames = [&] {
      // Intent: joint-frames-v1 and its thumb reference reach only declaring processors after their respective offers.
      std::ifstream input(fs::path(PACKAGED_MESH_FIXTURES) / "joint-frame-hand.json");
      auto recorded = json::parse(input); recorded["id"] = 1;
      const auto topologyOf = [](const std::string& bytes) { uint32_t header[3]; require(bytes.size() >= sizeof(header), "Mesh result must contain a header"); memcpy(header, bytes.data(), sizeof(header)); return json::parse(bytes.begin() + 12, bytes.begin() + 12 + header[1])["meshes"][0]["topology"].get<std::string>(); };
      for (const bool declared : {true, false}) for (const bool offered : {true, false}) for (const bool thumbOffered : {true, false}) {
        auto jointManifest = smoke; jointManifest["capabilities"] = declared ? json::array({"joint-frames-v1"}) : json::array();
        std::ofstream(root / "hand-mesh/mesh.json") << jointManifest.dump();
        PackagedMesh run; auto descriptor = run.start(root, selection); require(!descriptor.is_null(), "A joint-frames-v1 manifest must be accepted");
        json hello{{"epoch", "joint-frames"}, {"protocolVersion", 2}}; if (offered) hello["capabilities"] = json::array({"joint-frames-v1"});
        if (thumbOffered) hello["thumbRestFrames"] = true;
        int code; auto negotiated = json::parse(request(descriptor, L"/connect", hello, &code)); require(code == 200, "Modern consumer must negotiate");
        const bool sendsFrames = declared && offered, sendsThumb = sendsFrames && thumbOffered;
        require(negotiated["capabilities"].size() == (sendsFrames ? 1u : 0u), "joint-frames-v1 requires the page offer and processor declaration");
        require(sendsThumb ? negotiated.value("thumbRestFrames", false) : !negotiated.contains("thumbRestFrames"), "Thumb negotiation requires its own offer beside negotiated joint frames");
        waitReady(run, descriptor, hello);
        json frame{{"type", "frame"}, {"epoch", "joint-frames"}, {"version", 2}, {"runId", negotiated["runId"]}, {"settingsGeneration", 1}, {"sequence", 1}, {"revision", 0}, {"sentMs", 0}, {"sampleMs", 0}, {"hands", json::array({recorded})}};
        const auto fitted = request(descriptor, L"/frame", frame, &code); require(code == 200, "A valid recorded frame must reach the processor");
        require(topologyOf(fitted) == (sendsThumb ? "triangle-frames-thumb-rest" : sendsFrames ? "triangle-frames" : "triangle"), "The processor observes only the negotiated fields");
        auto old = frame; old["sequence"] = 2; old["hands"][0].erase("thumbRestFrame");
        const auto fallback = request(descriptor, L"/frame", old, &code); require(code == 200, "A packet without a thumb reference must still fit");
        require(topologyOf(fallback) == (sendsFrames ? "triangle-frames" : "triangle"), "No thumb reference is carried over to a later packet");
        auto reject = [&](json bad) { bad["sequence"] = 3; request(descriptor, L"/frame", bad, &code); require(code == 400, "Malformed frame must be refused"); };
        auto shortFrames = frame; shortFrames["hands"][0]["jointFrames"].erase(0); reject(shortFrames);
        auto skewed = frame; skewed["hands"][0]["jointFrames"][4] = json::array({0, 0, 0, 2}); reject(skewed);
        auto badRest = frame; badRest["hands"][0]["thumbRestFrame"] = json::array({0, 0, 0, 2}); reject(badRest);
        auto missing = frame; missing["hands"][0].erase("jointFrames"); reject(missing);
        auto unknownSide = frame; unknownSide["hands"][0]["handedness"] = "unknown"; reject(unknownSide);
        require(run.stop(), "Joint-frames run cleanup must verify");
      }
      std::ofstream(root / "hand-mesh/mesh.json") << smoke.dump();
      std::cout << "PASS packaged gateway: recorded joint and thumb rest frames, negotiation and legacy fallback, malformed frames refused\n";
    };
    // The test runner reclaims the focused fixture's copied executables after this process exits.
    if (jointFramesOnly) { testJointFrames(); return 0; }
    {
      PackagedMesh run; auto descriptor = run.start(root, selection); require(!descriptor.is_null(), "Packaged mesh must start");
      json hello{{"epoch", "fixture-epoch"}, {"protocolVersion", 2}, {"capabilities", json::array()}}; int code;
      auto negotiated = json::parse(request(descriptor, L"/connect", hello, &code)); require(code == 200, "Modern consumer must negotiate");
      waitReady(run, descriptor, hello);
      auto bad = descriptor; bad["token"] = std::string(64, '0'); request(bad, L"/frame", {}, &code); require(code == 403, "Bad credentials must fail");
      json points = json::array(); for (int i = 0; i < 21; ++i) points.push_back({0, 0, 0});
      json frame{{"type", "frame"}, {"epoch", "fixture-epoch"}, {"version", 2}, {"runId", negotiated["runId"]}, {"settingsGeneration", 1}, {"sequence", 1}, {"revision", 0}, {"sentMs", 0}, {"sampleMs", 0}, {"hands", json::array({{{"id", 1}, {"handedness", "left"}, {"keypoints", points}}})}};
      const auto result = request(descriptor, L"/frame", frame, &code); require(code == 200 && result.size() > 48, "Worker result must reach app");
      auto invalidHello = hello; invalidHello["epoch"] = "invalid-negotiation"; invalidHello["protocolVersion"] = "corrupt";
      request(descriptor, L"/connect", invalidHello, &code); require(code != 200, "Malformed negotiation must fail");
      frame["sequence"] = 2; request(descriptor, L"/frame", frame, &code); require(code == 200, "Bad negotiation must preserve current consumer");
      auto replacement = hello; replacement["epoch"] = "replacement-page";
      const auto second = json::parse(request(descriptor, L"/connect", replacement, &code));
      require(code == 200 && second["runId"] == negotiated["runId"], "Replacement client must reuse the owning run");
      require(second["state"]["drawingGeneration"].is_null(), "Replacement must clear previous drawing evidence");
      auto retired = frame; retired["sequence"] = 999;
      request(descriptor, L"/frame", retired, &code); require(code == 400, "Retired frames must not regain ownership");
      request(descriptor, L"/connect", hello, &code); require(code == 409, "Retired connect must not regain ownership");
      frame["epoch"] = replacement["epoch"]; frame["sequence"] = 0;
      const auto replacementBytes = request(descriptor, L"/frame", frame, &code);
      require(code == 200 && replacementBytes.size() > 48, "Replacement sequence must restart at zero");
      // This result is held until a fresh page connects and tries its first frame.
      const auto release = CreateEventW(nullptr, TRUE, FALSE, releaseName(negotiated).c_str());
      require(release != nullptr, "Retirement probe needs its run-owned release event");
      frame["sequence"] = 1; frame["revision"] = 7;
      request(descriptor, L"/frame", frame, &code); require(code == 204, "Slow request must not block replacement");
      auto thirdHello = hello; thirdHello["epoch"] = "third-page";
      request(descriptor, L"/connect", thirdHello, &code); require(code == 200, "Client replacement must work during old execution");
      frame["epoch"] = thirdHello["epoch"]; frame["sequence"] = 0; frame["revision"] = 0;
      request(descriptor, L"/frame", frame, &code); require(code == 204, "Retired in-flight geometry must not reach replacement");
      SetEvent(release); CloseHandle(release);
      std::string fresh;
      for (int i = 1; i < 100; ++i) {
        frame["sequence"] = i; fresh = request(descriptor, L"/frame", frame, &code);
        if (code == 200) break;
        require(code == 204, "Replacement must stay usable while retired execution drains"); Sleep(10);
      }
      require(code == 200 && run.status() == "Ready", "Retired result must drain without restarting or failing mesh");
      uint32_t header[3]; require(fresh.size() >= sizeof(header), "Replacement result needs a packet header"); memcpy(header, fresh.data(), sizeof(header));
      const auto freshMeta = json::parse(fresh.begin() + 12, fresh.begin() + 12 + header[1]);
      require(freshMeta["epoch"] == thirdHello["epoch"] && freshMeta["sequence"] == frame["sequence"], "Only current-epoch results may reach the app");
      const auto before = GetTickCount64(); require(run.stop(), "Owned tree cleanup must verify"); require(GetTickCount64() - before < 10000 && run.status() == "Stopped", "Uncooperative tree must stop within bounds");
      std::cout << "PASS start, negotiation, authenticated mesh result, forced child/grandchild stop\n";
      std::cout << "PASS replacement epochs, retired connects/frames/results, sequence reset and invalid negotiation rollback\n";
    }
    testJointFrames();
#ifdef PACKAGED_MESH_TESTING
    const auto waitFor = [](const std::function<bool()>& condition) {
      const auto end = GetTickCount64() + 15000;
      while (!condition() && GetTickCount64() < end) Sleep(5);
      require(condition(), "Deterministic lifecycle transition must complete");
    };
    {
      auto delayed = manifest; delayed["args"] = {"--slow-worker"};
      std::ofstream(root / "hand-mesh/mesh.json") << delayed.dump();
      std::atomic<uint64_t> clock{100000}; std::atomic<bool> release{false};
      PackagedMesh::TestHooks hooks; hooks.now = [&] { return clock.load(); };
      hooks.beforeVerify = [&](const std::atomic<bool>& active) { while (active && !release) Sleep(1); };
      PackagedMesh run(hooks); const auto descriptor = run.start(root, selection); int code;
      auto legacy = json::parse(request(descriptor, L"/connect", {{"epoch", "old-state"}, {"protocolVersion", 2}}, &code));
      require(code == 200 && legacy["state"]["phase"] == "Preparing", "Old SDK must receive its old non-ready state vocabulary");
      auto hello = json::parse(request(descriptor, L"/connect", {{"epoch", "verify-state"}, {"protocolVersion", 2}, {"stateCapabilities", {"verification-phase-v1"}}}, &code));
      require(code == 200 && hello["state"]["phase"] == "Verifying" && hello["state"]["appliedGeneration"].is_null(), "Negotiated SDK must distinguish verification without claiming readiness");
      for (int i = 0; i < 35; ++i) {
        clock += 1000;
        request(descriptor, L"/connect", {{"epoch", "verify-state"}, {"protocolVersion", 2}, {"stateCapabilities", {"verification-phase-v1"}}}, &code);
        require(code == 200 && run.status() == "Verifying", "Active hashing beyond preparation and initial-connection budgets must not spend either allowance");
      }
      release = true; waitFor([&] { return run.status() == "Preparing"; }); clock += 900;
      waitFor([&] { return run.status() == "Ready"; });
      const auto metrics = run.measurements();
      require(metrics["verificationMs"] == 35000 && metrics["preparationMs"] == 900 && metrics["verifiedFiles"] == 2, "Verification and preparation clocks/counts must be independent");
      require(run.stop(), "Verified run must drain all owned descendants");
    }
    for (const int mode : {0, 1, 2, 3}) {
      std::atomic<uint64_t> clock{100000};
      PackagedMesh::TestHooks hooks; hooks.now = [&] { return clock.load(); }; hooks.verificationLimitMs = mode == 0 ? 100 : 300000;
      hooks.beforeVerify = [&](const std::atomic<bool>& active) { while (active) Sleep(1); };
      PackagedMesh run(hooks); const auto descriptor = run.start(root, selection); int code;
      if (mode != 1) request(descriptor, L"/connect", {{"epoch", "cancel-state"}, {"protocolVersion", 2}}, &code);
      if (mode == 3) {
        const auto began = GetTickCount64(); require(run.stop(), "Stop during verification must verify no owned processes");
        require(GetTickCount64() - began < 1000, "Verification cancellation must not wait for processor cleanup");
        require(run.status() == "Stopped", "Late verification cannot revive a stopped run");
      } else {
        clock += mode == 0 ? 101 : mode == 1 ? 30001 : 2001;
        waitFor([&] { return run.status().find("Skeleton fallback") == 0; }); require(run.stop(), "Verification watchdog cleanup must complete");
      }
      require(run.measurements()["verifiedFiles"] == 0, "Retired verification must not hash or spawn after cancellation");
    }
    std::ofstream(root / "hand-mesh/mesh.json") << manifest.dump();
    {
      auto endless = manifest; endless["args"] = {"--endless-progress"}; std::ofstream(root / "hand-mesh/mesh.json") << endless.dump();
      std::atomic<uint64_t> clock{100000}; std::atomic<int> progress{0};
      PackagedMesh::TestHooks hooks; hooks.now = [&] { return clock.load(); }; hooks.progress = [&] { ++progress; };
      PackagedMesh run(hooks); const auto descriptor = run.start(root, selection); int code;
      const json hello{{"epoch", "progress-state"}, {"protocolVersion", 2}};
      request(descriptor, L"/connect", hello, &code);
      waitFor([&] { return progress > 0; }); clock += 900; request(descriptor, L"/connect", hello, &code);
      const auto count = progress.load(); waitFor([&] { return progress > count; });
      require(run.status() == "Preparing", "Progress within allowance stays non-ready");
      const auto undeclared = json::parse(request(descriptor, L"/connect", hello, &code));
      require(code == 200 && undeclared["state"]["progress"].is_null() && undeclared["state"]["step"].is_null(), "Progress from a processor that did not declare it is never reported");
      clock += 101;
      waitFor([&] { return run.status().find("Skeleton fallback") == 0; });
      require(run.measurements()["timeoutCause"] == "preparation" && run.measurements()["preparationMs"] == 1001, "Observed progress never renews the hard fake-clock allowance");
      require(run.stop(), "Endless preparation progress cannot renew the allowance or leave descendants");
    }
    {
      // A package's loading bar fills from this state, as it does from the panel's run.
      auto declared = manifest; declared["args"] = {"--endless-progress"}; declared["capabilities"] = {"preparation-progress-v1"};
      std::ofstream(root / "hand-mesh/mesh.json") << declared.dump();
      std::atomic<int> progress{0};
      PackagedMesh::TestHooks hooks; hooks.progress = [&] { ++progress; };
      PackagedMesh run(hooks); const auto descriptor = run.start(root, selection); int code;
      const json hello{{"epoch", "progress-report"}, {"protocolVersion", 2}};
      request(descriptor, L"/connect", hello, &code);
      waitFor([&] { return progress > 0; });
      const auto reported = json::parse(request(descriptor, L"/connect", hello, &code));
      require(code == 200 && reported["state"]["phase"] == "Preparing", "Reported progress keeps the run non-ready");
      require(reported["state"]["progress"] == 0.5 && reported["state"]["step"] == "models", "Declared preparation progress must reach the page state");
      require(run.stop(), "Progress-reporting run must drain all owned descendants");
    }
    {
      // A report below the bar holds it, with its step: the bar never goes back. No runtime work here, so the
      // processor's reports fill the whole bar.
      auto falling = manifest; falling["args"] = {"--falling-progress"}; falling["capabilities"] = {"preparation-progress-v1"};
      std::ofstream(root / "hand-mesh/mesh.json") << falling.dump();
      std::atomic<int> progress{0};
      PackagedMesh::TestHooks hooks; hooks.progress = [&] { ++progress; };
      PackagedMesh run(hooks); const auto descriptor = run.start(root, selection); int code;
      const json hello{{"epoch", "progress-falling"}, {"protocolVersion", 2}};
      request(descriptor, L"/connect", hello, &code);
      waitFor([&] { return progress > 10; });
      const auto held = json::parse(request(descriptor, L"/connect", hello, &code));
      require(code == 200 && held["state"]["progress"] == 0.6 && held["state"]["step"] == "models", "A lower report never moves the loading bar or its step back");
      require(run.stop(), "Falling-progress run must drain all owned descendants");
    }
    std::ofstream(root / "hand-mesh/mesh.json") << manifest.dump();
    for (const int mode : {0, 1, 2}) {
      if (mode == 0) std::ofstream(root / "hand-mesh/extra.bin") << "UNEXPECTED";
      if (mode == 1) std::ofstream(root / "hand-mesh/worker.exe", std::ios::app) << "CHANGED";
      if (mode == 2) require(CreateHardLinkW((root / "hand-mesh/alias.bin").c_str(), (root / "hand-mesh/worker.exe").c_str(), nullptr), "Hardlink fixture must be created");
      PackagedMesh run; require(!run.start(root, selection).is_null(), "Inventory errors remain asynchronous skeleton-only failures");
      waitFor([&] { return run.status().find("Skeleton fallback") == 0; }); require(run.stop(), "Unsafe inventory must leave no owned processing");
      if (mode == 0) fs::remove(root / "hand-mesh/extra.bin");
      if (mode == 1) fs::copy_file(fixtureWorker, root / "hand-mesh/worker.exe", fs::copy_options::overwrite_existing);
      if (mode == 2) fs::remove(root / "hand-mesh/alias.bin");
    }
    {
      auto collision = manifest; collision["files"].push_back({{"file", "WORKER.EXE"}, {"sha256", manifest["files"][0]["sha256"]}});
      std::ofstream(root / "hand-mesh/mesh.json") << collision.dump();
      PackagedMesh run; require(run.start(root, selection).is_null(), "Case-colliding manifest members must fail before threads");
      auto maximum = manifest;
      for (int i = 1; i < 32768; ++i) maximum["files"].push_back({{"file", "member-" + std::to_string(i)}, {"sha256", std::string(64, '0')}});
      std::ofstream(root / "hand-mesh/mesh.json") << maximum.dump();
      PackagedMesh bounded; require(!bounded.start(root, selection).is_null(), "32768-member manifests remain admitted, with hashes mandatory");
      waitFor([&] { return bounded.status().find("Skeleton fallback") == 0; }); require(bounded.stop(), "Missing large-inventory files cannot spawn");
      maximum["files"].push_back({{"file", "one-too-many"}, {"sha256", std::string(64, '0')}});
      std::ofstream(root / "hand-mesh/mesh.json") << maximum.dump();
      PackagedMesh excess; require(excess.start(root, selection).is_null(), "32769-member manifests must fail explicitly");
      auto huge = manifest; huge["padding"] = std::string(8 * 1024 * 1024, 'x'); std::ofstream(root / "hand-mesh/mesh.json") << huge.dump();
      PackagedMesh oversized; require(oversized.start(root, selection).is_null(), "Manifests beyond 8 MiB must fail explicitly");
    }
    std::ofstream(root / "hand-mesh/mesh.json") << manifest.dump();
    std::cout << "PASS independent Verifying/Preparing clocks, old/new SDK state negotiation, bounded cancellation and consumer watchdogs\n";
    std::cout << "PASS exact hashes/membership/links/case collisions, manifest limits and non-renewable preparation progress\n";
#endif
    {
      auto delayed = smoke; delayed["settings"] = {{"delayMs", 150}};
      std::ofstream(root / "hand-mesh/mesh.json") << delayed.dump();
      PackagedMesh run; const auto descriptor = run.start(root, selection); require(!descriptor.is_null(), "Delayed packaged processor must start");
      const auto hello = json::parse(request(descriptor, L"/connect", {{"epoch", "delayed-page"}, {"protocolVersion", 2}}));
      waitReady(run, descriptor, {{"epoch", "delayed-page"}, {"protocolVersion", 2}});
      json points = json::array(); for (int i = 0; i < 21; ++i) points.push_back({0, 0, 0});
      json frame{{"type", "frame"}, {"epoch", "delayed-page"}, {"version", 2}, {"runId", hello["runId"]}, {"settingsGeneration", 1},
        {"sequence", 0}, {"revision", 0}, {"sentMs", 0}, {"sampleMs", 0}, {"maxAgeMs", 500},
        {"hands", json::array({{{"id", 1}, {"handedness", "left"}, {"keypoints", points}}})}};
      int code; json drawing;
      for (const auto& age : std::vector<json>{99, 2001, -1, 100.5, true, nullptr, "500", json::object()}) {
        auto invalid = frame; invalid["maxAgeMs"] = age;
        request(descriptor, L"/frame", invalid, &code); require(code == 400, "Unsafe client age allowance must be rejected before sequence changes");
      }
      const auto bytes = request(descriptor, L"/frame", frame, &code, &drawing);
      require(code == 200 && bytes.size() > 48, "A 150-ms packaged fit must honor the standard client's 500-ms allowance");
      require(drawing["drawingGeneration"].is_null(), "Delivery alone cannot claim drawing");
      Sleep(120); frame["sequence"] = 1; frame["drawingGeneration"] = 1;
      request(descriptor, L"/frame", frame, &code, &drawing);
      require(code == 200 && drawing["drawingGeneration"] == 1, "Drawing evidence past 100 ms must use the acknowledged client allowance");
      Sleep(510); frame["sequence"] = 2;
      request(descriptor, L"/frame", frame, &code, &drawing);
      require(code == 200 && drawing["drawingGeneration"].is_null(), "Evidence expires from the prior dispatch, not response receipt or later requests");
      frame["sequence"] = 3; frame["maxAgeMs"] = 100;
      request(descriptor, L"/frame", frame, &code); require(code == 204, "An explicit legacy allowance must still discard a 150-ms result");
      require(run.stop(), "Delayed packaged processor cleanup must verify");
      std::cout << "PASS delayed packaged fits, bounded client allowance, current SDK headers and source-aged drawing evidence\n";
    }
    std::ofstream(root / "hand-mesh/mesh.json") << manifest.dump();
    // Every consumed manifest field is type-checked before any thread is started.
    const std::vector<std::pair<std::string, json>> invalidMetadata{
      {"preparationTimeoutMs", "corrupt"}, {"preparationTimeoutMs", nullptr}, {"preparationTimeoutMs", true},
      {"preparationTimeoutMs", json::object()}, {"preparationTimeoutMs", json::array()},
      {"preparationTimeoutMs", 999}, {"preparationTimeoutMs", 120001}, {"preparationTimeoutMs", 1000.5},
      {"preparationTimeoutMs", UINT64_MAX}, {"cwd", 42}, {"cwd", "../outside"}, {"owner", 42},
      {"owner", "unknown:fixture"}, {"id", false}, {"settingsVersion", "corrupt"},
      {"settingsVersion", UINT64_MAX}, {"protocolVersion", "2"}, {"program", 42},
      {"args", json::array({"--slow-worker", 5})}, {"settings", json::array()},
      {"settings", {{"quality", json::array()}}}, {"capabilities", false},
      {"capabilities", json::array({"unknown"})}, {"capabilities", json::array({"live-configure-v1", "live-configure-v1"})},
      {"files", json::array({{{"file", "worker.exe"}, {"sha256", false}}})}, {"supervisorSha256", nullptr}
    };
    for (const auto& [key, value] : invalidMetadata) {
      auto bad = manifest; bad["args"] = {"--slow-worker"}; bad[key] = value;
      std::ofstream(root / "hand-mesh/mesh.json") << bad.dump();
      PackagedMesh invalid;
      require(invalid.start(root, selection).is_null(), "Malformed metadata must be rejected before threads start");
      require(invalid.status().find("Skeleton fallback") == 0, "Malformed metadata must preserve host with a bounded fallback reason");
      require(invalid.stop(), "Rejected metadata must leave no owned processing");
    }
    for (const auto key : {"files", "owner", "settingsVersion", "settings", "args", "capabilities", "program", "supervisorSha256"}) {
      auto missing = manifest; missing.erase(key); std::ofstream(root / "hand-mesh/mesh.json") << missing.dump();
      PackagedMesh invalid; require(invalid.start(root, selection).is_null(), "Missing metadata must not assert or terminate the host");
    }
    {
      auto defaults = manifest; defaults.erase("preparationTimeoutMs"); defaults.erase("cwd"); defaults["args"] = {"--slow-worker"};
      std::string unicode; for (int i = 0; i < 80; ++i) unicode += "\xE6\xB8\xAC";
      defaults["settings"]["mode"] = unicode; // Declaration limits count UTF-16 units, not UTF-8 bytes.
      std::ofstream(root / "hand-mesh/mesh.json") << defaults.dump();
      PackagedMesh optional; const auto descriptor = optional.start(root, selection); require(!descriptor.is_null(), "Absent optional metadata must use bounded defaults");
      waitReady(optional, descriptor, {{"epoch", "default-page"}, {"protocolVersion", 2}});
      require(optional.stop(), "Defaulted preparation must clean up its worker tree");
    }
    {
      auto badOutput = smoke; badOutput["args"] = {"--bad-ready"}; std::ofstream(root / "hand-mesh/mesh.json") << badOutput.dump();
      PackagedMesh malformed; const auto descriptor = malformed.start(root, selection); require(!descriptor.is_null(), "Bad processor output is asynchronous mesh-only failure");
      waitFailure(malformed, descriptor);
      require(malformed.measurements()["timeoutCause"].is_null(), "Bad Ready must fail decoding rather than an accidental startup timeout");
      require(malformed.status().find("Skeleton fallback") == 0, "Processor decode exceptions must not escape the reader thread");
      require(malformed.stop(), "Malformed processor output must still verify cleanup");
    }
    std::ofstream(root / "hand-mesh/mesh.json") << manifest.dump();
    std::cout << "PASS malformed and missing manifest fields, safe optional defaults and watchdog survival\n";
    std::cout << "PASS malformed negotiation and processor packets stay inside thread exception boundaries\n";
    {
      struct Gate final:prerequisite::Gate {
        std::atomic<bool> allowed{false},alive{true};
        json awaitSnapshot(const std::atomic<bool>& running)override{while(running&&alive&&!allowed)Sleep(5);return running&&alive?json{{"version",1},{"snapshot","fixture-snapshot"},{"inventorySha256",std::string(64,'0')}}:json();}
        bool eligible()const override{return allowed&&alive;}void stop()override{alive=false;}
      };
      auto withPrerequisite=smoke;withPrerequisite["prerequisite"]={{"version",1}};
      std::ofstream(root / "hand-mesh/mesh.json")<<withPrerequisite.dump();
      {PackagedMesh unsupported;require(unsupported.start(root,selection).is_null(),"Declared prerequisite refuses a missing native factory");}
      auto gate=std::make_shared<Gate>();PackagedMesh gated;auto descriptor=gated.start(root,selection,[gate](const std::wstring&,const json&){return gate;});require(!descriptor.is_null(),"Prerequisite gateway starts independently");int code=0;
      auto hello=json{{"epoch","prerequisite-app"},{"protocolVersion",2},{"capabilities",json::array()}};auto connected=json::parse(request(descriptor,L"/connect",hello,&code));require(code==200,"Skeleton consumer connects while prerequisite missing");
      json frame{{"type","frame"},{"version",2},{"epoch","prerequisite-app"},{"runId",connected["runId"]},{"settingsGeneration",1},{"sequence",0},{"revision",0},{"sentMs",0},{"sampleMs",0},{"hands",json::array()}};
      auto began=GetTickCount64();for(int i=0;i<20;++i){frame["sequence"]=i;request(descriptor,L"/frame",frame,&code);require(code==204,"Skeleton-only frames stay nonblocking during setup");Sleep(10);}require(GetTickCount64()-began<1500,"Prerequisite does not spend the preparation deadline");
      gate->allowed=true;waitReady(gated,descriptor,hello);require(gated.status()=="Ready","Current prerequisite evidence acknowledged before mesh readiness");gate->allowed=false;waitFailure(gated,descriptor);require(gated.status().find("Skeleton fallback")==0,"Dismissed epoch cannot continue mesh attachment");require(gated.stop(),"Gated tree cleanup");
      withPrerequisite["args"]={"--drop-prerequisite"};std::ofstream(root/"hand-mesh/mesh.json")<<withPrerequisite.dump();auto absentAck=std::make_shared<Gate>();absentAck->allowed=true;PackagedMesh unchecked;const auto uncheckedDescriptor=unchecked.start(root,selection,[absentAck](const std::wstring&,const json&){return absentAck;});require(!uncheckedDescriptor.is_null(),"Missing acknowledgment is optional asynchronous failure");waitFailure(unchecked,uncheckedDescriptor);require(unchecked.status().find("Skeleton fallback")==0,"Processor must acknowledge checked snapshot consumption");require(unchecked.stop(),"Failed gated tree drains");
#ifdef PACKAGED_MESH_TESTING
      // Compose first-run consent with the responsive-launch generation fence.
      // Policy remains 1 s; long consent cannot spend it or the initial lease.
      auto policy = manifest; policy["prerequisite"] = {{"version", 1}};
      std::ofstream(root / "hand-mesh/mesh.json") << policy.dump();
      {
        auto consent = std::make_shared<Gate>(); LaunchProbe probe("reserved");
        const auto address = probe.run->start(root, selection, [consent](const std::wstring&, const json&) { return consent; });
        require(!address.is_null(), "Consent gateway starts without reserving a launch");
        awaitMesh([&] { return probe.run->status() == "AwaitingPrerequisite"; }, "Verification must yield to consent");
        probe.clock += 60000; Sleep(120);
        require(probe.run->status() == "AwaitingPrerequisite" && !probe.reached && probe.resumes == 0,
                "No launch or watchdog deadline may run behind consent");
        require(probe.run->measurements()["preparationMs"] == 0 && probe.run->measurements()["consumerMs"] == 0,
                "Consent wait spends neither preparation nor consumer allowance");
        consent->allowed = true;
        awaitMesh([&] { return probe.reached.load(); }, "Only checked consent reserves a launch");
        Sleep(120);
        require(probe.run->status() == "Preparing", "Initial consumer origin starts after consent, not verification");
        probe.clock += 999; int status;
        request(address, L"/connect", meshHello(), &status); Sleep(60);
        require(status == 200 && probe.run->status() == "Preparing", "Post-consent stalled launch stays responsive below policy deadline");
        probe.clock += 2;
        awaitMesh([&] { return probe.run->status().find("Skeleton fallback") == 0; }, "Preparation expires after consent despite stalled launch");
        require(probe.run->measurements()["timeoutCause"] == "preparation" && probe.run->measurements()["preparationMs"] == 1001,
                "Post-consent failure retains the original frozen preparation evidence");
        probe.release = true;
        require(probe.run->stop() && probe.resumes == 0, "Expired consent generation cannot resume a late process");
      }
      {
        auto consent = std::make_shared<Gate>(); LaunchProbe probe("reserved");
        require(!probe.run->start(root, selection, [consent](const std::wstring&, const json&) { return consent; }).is_null(), "Pending consent starts asynchronously");
        awaitMesh([&] { return probe.run->status() == "AwaitingPrerequisite"; }, "Stop probe must reach consent");
        require(probe.run->stop() && !consent->alive && !probe.reached && probe.resumes == 0,
                "Stop retires consent without creating a processor and stops its prerequisite owner");
      }
#endif
      std::ofstream(root/"hand-mesh/mesh.json")<<manifest.dump();
      std::cout<<"PASS prerequisite waits preserve skeleton frames, preparation budgets and acknowledged current-epoch snapshots\n";
    }
    for (int i = 0; i < 100; ++i) { std::error_code error; if (fs::remove(root / "hand-mesh/worker.exe", error)) break; Sleep(50); }
    require(!fs::exists(root / "hand-mesh/worker.exe"), "Stopped worker image must be reclaimable"); { PackagedMesh missing; const auto descriptor = missing.start(root, selection); require(!descriptor.is_null(), "Gateway must remain available during validation"); waitFailure(missing, descriptor); require(missing.status().find("Skeleton fallback") == 0, "Missing runtime must have visible reason"); }
    { PackagedMesh traversal; require(traversal.start(root, {{"version", 1}, {"manifest", "../mesh.json"}}).is_null(), "Traversal must fail"); }
    fs::remove_all(root); std::cout << "PASS missing runtime and unsafe selection skeleton fallback\n";
#ifdef PACKAGED_MESH_TESTING
    launchTests(root.parent_path() / (L"mesh-launch-" + std::to_wstring(GetCurrentProcessId())), fs::path(exe).parent_path());
    timingTests(root.parent_path() / (L"mesh-timing-" + std::to_wstring(GetCurrentProcessId())), fs::path(exe).parent_path());
    linkedInstallTests(root.parent_path() / (L"L" + std::to_wstring(GetCurrentProcessId())), fs::path(exe).parent_path());
    archiveInstallTests(root.parent_path() / (L"A" + std::to_wstring(GetCurrentProcessId())), fs::path(exe).parent_path());
#endif
    return 0;
  } catch (const std::exception& e) { std::cerr << e.what() << '\n'; return 1; }
}
#endif
