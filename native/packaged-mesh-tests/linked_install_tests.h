#pragma once
// A deployment agent that installs from a content-addressed store hard-links every file into the version folder.
// The packaged mesh must then run from a private verified copy, never from the linked files.
#include <mutex>
#include <vector>

inline std::string utf8Path(const fs::path& path) {
  const auto w = path.wstring(); const int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), int(w.size()), nullptr, 0, nullptr, nullptr);
  std::string out(n, 0); WideCharToMultiByte(CP_UTF8, 0, w.data(), int(w.size()), out.data(), n, nullptr, nullptr); return out;
}
inline DWORD linkCount(const fs::path& file) {
  HANDLE h = CreateFileW(file.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
  require(h != INVALID_HANDLE_VALUE, "Linked fixture file must open");
  BY_HANDLE_FILE_INFORMATION info{}; const bool ok = GetFileInformationByHandle(h, &info); CloseHandle(h);
  require(ok, "Linked fixture file must report its links"); return info.nNumberOfLinks;
}
struct MeshLog {
  std::mutex mutex; std::vector<std::string> lines;
  std::function<void(const std::string&)> sink() { return [this](const std::string& line) { std::lock_guard lock(mutex); lines.push_back(line); }; }
  bool has(const std::string& text) { std::lock_guard lock(mutex); for (const auto& l : lines) if (l.find(text) != std::string::npos) return true; return false; }
  std::string all() { std::lock_guard lock(mutex); std::string s; for (const auto& l : lines) s += l + "\n"; return s; }
  void clear() { std::lock_guard lock(mutex); lines.clear(); }
};
inline void linkedInstallTests(const fs::path& scratch, const fs::path& binaries) {
  // Short fixture names leave room for field-depth files below a realistic app data folder.
  const auto store = scratch / "s", install = scratch / "i", data = scratch / "d";
  fs::create_directories(store); fs::create_directories(install / "hand-mesh/pkg/a"); fs::create_directories(install / "hand-mesh/pkg/b");
  fs::copy_file(binaries / "mesh-fixture.exe", store / "worker"); fs::copy_file(binaries / "mesh-supervisor.exe", store / "supervisor");
  std::ofstream(store / "empty").close(); std::ofstream(store / "deep") << "deep";
  const auto empty = hash(store / "empty"), deep = hash(store / "deep");
  // A file `depth` characters below the version folder (counting "hand-mesh/"); the field tree's deepest is about 150.
  const auto deepName = [](size_t depth) { require(depth > 80, "Deep fixture needs room"); return "pkg/" + std::string(60, 'f') + "/" + std::string(depth - 75, 'g'); };
  const auto linkDeep = [&](const std::string& name) {
    const auto to = install / "hand-mesh" / fs::path(name); fs::create_directories(to.parent_path());
    require(CreateHardLinkW(to.c_str(), (store / "deep").c_str(), nullptr), "Deep linked fixture must be created");
  };
  json manifest{{"version", 1}, {"owner", "workspace:fixture"}, {"id", "surface"}, {"protocolVersion", 2}, {"program", "worker.exe"}, {"cwd", "."}, {"args", {"--worker"}},
    {"supervisorSha256", hash(store / "supervisor")}, {"settingsVersion", 1}, {"settings", {{"quality", 2}}}, {"capabilities", json::array()}, {"preparationTimeoutMs", 10000},
    {"files", json::array({{{"file", "worker.exe"}, {"sha256", hash(store / "worker")}}, {{"file", "pkg/a/__init__.py"}, {"sha256", empty}}, {{"file", "pkg/b/__init__.py"}, {"sha256", empty}}, {{"file", deepName(150)}, {"sha256", deep}}})}};
  const auto writeManifest = [&](const json& m) { std::ofstream(store / "mesh.json", std::ios::binary | std::ios::trunc) << m.dump(); };
  writeManifest(manifest);
  // Every installed path is a hard link into the store; the empty file is shared by two paths, as agents do.
  for (const auto& [to, from] : std::vector<std::pair<fs::path, fs::path>>{{install / "hand-mesh/worker.exe", store / "worker"}, {install / "mesh-supervisor.exe", store / "supervisor"},
      {install / "hand-mesh/mesh.json", store / "mesh.json"}, {install / "hand-mesh/pkg/a/__init__.py", store / "empty"}, {install / "hand-mesh/pkg/b/__init__.py", store / "empty"}})
    require(CreateHardLinkW(to.c_str(), from.c_str(), nullptr), "Hard-linked install fixture must be created");
  linkDeep(deepName(150));
  require(linkCount(install / "hand-mesh/worker.exe") == 2 && linkCount(install / "hand-mesh/pkg/a/__init__.py") == 3, "Fixture must share files through links");
  const auto generationOf = [&] { std::ifstream in(store / "mesh.json", std::ios::binary); std::string bytes((std::istreambuf_iterator<char>(in)), {});
    BCRYPT_ALG_HANDLE alg; unsigned char digest[32]; BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0); BCryptHash(alg, nullptr, 0, reinterpret_cast<PUCHAR>(bytes.data()), ULONG(bytes.size()), digest, 32); BCryptCloseAlgorithmProvider(alg, 0);
    std::string out; const char* h = "0123456789abcdef"; for (auto b : digest) { out += h[b >> 4]; out += h[b & 15]; } return data / "mesh" / out.substr(0, 16); };
  // The plain copy root the processor sees: <data>\mesh\<16 hex>\ .
  const auto copyRootLength = fs::path(data).lexically_normal().make_preferred().wstring().size() + 1 + 4 + 1 + 16 + 1;
  const auto hello = json{{"epoch", "linked-page"}, {"protocolVersion", 2}, {"stateCapabilities", {"verification-phase-v1"}}};
  MeshLog log;
  const auto runReady = [&](const char* expected) {
    log.clear(); PackagedMesh run; run.configure(data.wstring(), log.sink());
    const auto descriptor = run.start(install, meshSelection); require(!descriptor.is_null(), "Linked install must start its gateway");
    const auto began = GetTickCount64();
    while (run.status() != "Ready") {
      if (run.status().find("Skeleton fallback") == 0) throw std::runtime_error("Linked install failed: " + run.status() + "\n" + log.all());
      require(GetTickCount64() - began < 30000, "Linked install startup has a finite deadline");
      int code; request(descriptor, L"/connect", hello, &code); require(code == 200, "Consumer heartbeat during private copy"); Sleep(50);
    }
    require(log.has(expected), (std::string("Expected log line: ") + expected + "\n" + log.all()).c_str());
    require(run.stop(), "Private-copy run must drain its owned tree");
  };
  const auto runFails = [&](const char* expected, PackagedMesh::TestHooks hooks = {}) {
    log.clear(); PackagedMesh run(hooks); run.configure(data.wstring(), log.sink());
    const auto descriptor = run.start(install, meshSelection); require(!descriptor.is_null(), "Inventory errors remain asynchronous");
    const auto began = GetTickCount64();
    while (run.status().find("Skeleton fallback") != 0) {
      require(run.status() != "Ready", "A changed linked install must never reach Ready");
      require(GetTickCount64() - began < 30000, "Linked failure has a finite deadline");
      int code; request(descriptor, L"/connect", hello, &code); Sleep(50);
    }
    require(log.has("[mesh] Failed: Packaged mesh runtime missing, unsafe or changed (") && log.has(expected), (std::string("Failure must reach the host log: ") + expected + "\n" + log.all()).c_str());
    require(log.all().find(utf8Path(scratch)) == std::string::npos, "Log lines must not carry absolute paths");
    require(run.stop(), "Failed linked run must leave no owned tree");
  };

  // Without a private folder a linked install keeps failing closed, with its reason in the log.
  {
    log.clear(); PackagedMesh run; run.configure(L"", log.sink());
    const auto descriptor = run.start(install, meshSelection); require(!descriptor.is_null(), "Gateway starts");
    awaitMesh([&] { int code; request(descriptor, L"/connect", hello, &code); return run.status().find("Skeleton fallback") == 0; }, "Linked install without a private folder must fail");
    require(log.has("without a private copy folder"), log.all().c_str()); require(run.stop(), "Refused run drains");
  }
  // An older generation left by a previous version is retired when a new copy is made.
  const auto stale = data / "mesh" / std::string(64, 'a'); fs::create_directories(stale); std::ofstream(stale / "old.bin") << "old";
  runReady("[mesh] Private copy made: ");
  const auto copy = generationOf();
  require(linkCount(copy / "hand-mesh/worker.exe") == 1 && linkCount(copy / "hand-mesh/pkg/a/__init__.py") == 1 && linkCount(copy / "mesh-supervisor.exe") == 1, "Every executed file must have one link");
  require(!fs::exists(stale), "Older generations are retired");
  require(copyRootLength + 150 <= 259 && linkCount(copy / "hand-mesh" / fs::path(deepName(150))) == 1, "A field-depth file is copied and fits MAX_PATH");
  std::cout << "field depth: copy root " << copyRootLength << " + 150 = " << copyRootLength + 150 << " characters\n";
  std::cout << "PASS hard-linked install reaches Ready from a single-link private copy and retires older generations\n";
  runReady("[mesh] Private copy reused: ");
  require(!log.has("Private copy made"), "A verified copy is reused without copying");
  awaitMesh([&] { std::ofstream out(copy / "hand-mesh/worker.exe", std::ios::app | std::ios::binary); out << "TAMPERED"; return bool(out); }, "Stopped copy must accept a tamper fixture");
  runReady("rebuilding");
  require(log.has("[mesh] Private copy made: ") && hash(copy / "hand-mesh/worker.exe") == manifest["files"][0]["sha256"].get<std::string>(), "A changed copy is rebuilt once from the verified install");
  require(CreateHardLinkW((scratch / "alias.exe").c_str(), (copy / "hand-mesh/worker.exe").c_str(), nullptr), "Copy alias fixture");
  runReady("rebuilding"); fs::remove(scratch / "alias.exe");
  require(linkCount(copy / "hand-mesh/worker.exe") == 1, "A copy that gained a link is rebuilt");
  std::cout << "PASS verified copy reuse and one-time repair of a tampered or linked copy\n";

  // The linked tree is only a byte source: an unexpected file or a hash mismatch still fails before any copy runs.
  require(CreateHardLinkW((install / "hand-mesh/extra.bin").c_str(), (store / "worker").c_str(), nullptr), "Unexpected linked file fixture");
  auto changed = manifest; changed["settings"]["quality"] = 3; writeManifest(changed);
  runFails("Unexpected mesh runtime file: hand-mesh/extra.bin");
  require(!fs::exists(generationOf()), "No copy is published for an unexpected file");
  fs::remove(install / "hand-mesh/extra.bin");
  changed["files"][0]["sha256"] = std::string(64, '0'); writeManifest(changed);
  runFails("Mesh runtime changed: hand-mesh/worker.exe");
  require(!fs::exists(generationOf()), "No copy is published for changed bytes");
  std::cout << "PASS linked installs with unexpected or changed files fail before publication, with the cause in the log\n";

  // At the limit: the final path is exactly 259 characters, so the longer work folder needs the host's \?\ paths.
  const auto limit = 259 - copyRootLength;
  linkDeep(deepName(limit)); linkDeep(deepName(limit + 1));
  auto boundary = manifest; boundary["settings"]["quality"] = 5; boundary["files"].push_back({{"file", deepName(limit)}, {"sha256", deep}}); writeManifest(boundary);
  fs::remove(install / "hand-mesh" / fs::path(deepName(limit + 1)));
  runReady("longest path 259, ");
  std::cout << "PASS a copy whose longest path is exactly 259 characters reaches Ready through extended host paths\n";
  // Over the limit: refused before copying, with the length in the log, and again on the next start without copying.
  linkDeep(deepName(limit + 1));
  auto tooLong = manifest; tooLong["settings"]["quality"] = 6; tooLong["files"].push_back({{"file", deepName(limit + 1)}, {"sha256", deep}}); writeManifest(tooLong);
  fs::remove(install / "hand-mesh" / fs::path(deepName(limit)));
  for (int attempt = 0; attempt < 2; ++attempt) {
    runFails("Private mesh copy path too long: 260 characters for hand-mesh/pkg/");
    require(!log.has("Private copy made") && !fs::exists(generationOf()), "A too-long copy is never made");
  }
  fs::remove(install / "hand-mesh" / fs::path(deepName(limit + 1)));
  std::cout << "PASS a copy longer than MAX_PATH is refused before copying, with its length in the log, on every start\n";
  // A made copy that fails verification is recorded: later starts of the same inputs fail at once without copying.
  auto recorded = manifest; recorded["settings"]["quality"] = 7; writeManifest(recorded);
  {
    PackagedMesh::TestHooks hooks;
    hooks.launchStage = [&](const char* stage) { if (std::string_view(stage) == "published") std::ofstream(generationOf() / "hand-mesh/worker.exe", std::ios::app | std::ios::binary) << "BROKEN"; };
    runFails("Mesh runtime changed: hand-mesh/worker.exe", hooks);
  }
  require(fs::exists(generationOf().string() + ".failed") && !fs::exists(generationOf()), "The failed generation is recorded and its copy removed");
  runFails("failed verification before; not copying again");
  require(!log.has("Private copy made"), "A recorded failure never copies again");
  std::cout << "PASS a copy that fails verification is recorded and never copied again for the same inputs\n";

  // Cancellation during the copy publishes nothing and leaves no work folder; the next start copies afresh.
  changed = manifest; changed["settings"]["quality"] = 4; writeManifest(changed);
  {
    std::atomic<uint64_t> clock{100000}; PackagedMesh::TestHooks hooks; hooks.now = [&] { return clock.load(); };
    hooks.verificationLimitMs = 1000; hooks.copyAllowanceMs = 1000;
    hooks.launchStage = [&](const char* stage) { if (std::string_view(stage) == "copy") clock += 5000; };
    log.clear(); PackagedMesh run(hooks); run.configure(data.wstring(), log.sink());
    const auto descriptor = run.start(install, meshSelection); int code; request(descriptor, L"/connect", hello, &code);
    awaitMesh([&] { request(descriptor, L"/connect", hello, &code); return run.status().find("Skeleton fallback") == 0; }, "Expired copy must fail");
    require(run.stop(), "Cancelled copy drains");
    require(log.has("[mesh] Failed: Mesh verification timed out"), log.all().c_str());
  }
  require(!fs::exists(generationOf()), "A cancelled copy publishes nothing");
  for (const auto& entry : fs::directory_iterator(data / "mesh")) require(entry.path().filename().wstring().rfind(L".work-", 0) != 0, "A cancelled copy leaves no work folder");
  runReady("[mesh] Private copy made: ");
  std::cout << "PASS cancelled private copy publishes nothing and the next start copies afresh\n";
  // A just-stopped worker image can stay mapped briefly; cleanup is retried, not a test result.
  for (int i = 0; i < 100; ++i) { std::error_code error; fs::remove_all(scratch, error); if (!error) break; Sleep(50); }
}
