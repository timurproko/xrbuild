#pragma once
// A packaged mesh runtime may arrive as one stored archive (`zip-stored-v1`) beside mesh.json. A deployment agent links
// that archive, the manifest and the supervisor from its store; the host unpacks the archive into the private verified
// copy and runs only from there. Requires linked_install_tests.h (utf8Path, linkCount, MeshLog).
#include <algorithm>
#include <map>
#include <random>

inline uint32_t testCrc32(const std::string& bytes) {
  uint32_t crc = 0xffffffffu;
  for (unsigned char c : bytes) { crc ^= c; for (int k = 0; k < 8; ++k) crc = crc & 1 ? 0xEDB88320u ^ (crc >> 1) : crc >> 1; }
  return ~crc;
}
inline std::string fileBytes(const fs::path& path) { std::ifstream in(path, std::ios::binary); return std::string((std::istreambuf_iterator<char>(in)), {}); }
inline void putLe(std::string& out, uint64_t value, int bytes) { for (int i = 0; i < bytes; ++i) out += char((value >> (8 * i)) & 0xff); }
// The same layout as the build's writer: stored, flags 0x0800, fixed 1980-01-01 time, sorted names, no extras.
inline void writeTestArchive(const fs::path& out, std::map<std::string, fs::path> members) {
  std::ofstream file(out, std::ios::binary | std::ios::trunc); std::string central; uint64_t offset = 0;
  for (const auto& [name, source] : members) {
    const auto bytes = fileBytes(source); const auto crc = testCrc32(bytes);
    std::string header; putLe(header, 0x04034b50, 4); putLe(header, 20, 2); putLe(header, 0x0800, 2); putLe(header, 0, 2); putLe(header, 0, 2); putLe(header, 33, 2);
    putLe(header, crc, 4); putLe(header, bytes.size(), 4); putLe(header, bytes.size(), 4); putLe(header, name.size(), 2); putLe(header, 0, 2);
    file << header << name << bytes;
    putLe(central, 0x02014b50, 4); putLe(central, 20, 2); putLe(central, 20, 2); putLe(central, 0x0800, 2); putLe(central, 0, 2); putLe(central, 0, 2); putLe(central, 33, 2);
    putLe(central, crc, 4); putLe(central, bytes.size(), 4); putLe(central, bytes.size(), 4); putLe(central, name.size(), 2); putLe(central, 0, 2); putLe(central, 0, 2);
    putLe(central, 0, 2); putLe(central, 0, 2); putLe(central, 0, 4); putLe(central, offset, 4); central += name;
    offset += header.size() + name.size() + bytes.size();
  }
  std::string end; putLe(end, 0x06054b50, 4); putLe(end, 0, 4); putLe(end, members.size(), 2); putLe(end, members.size(), 2); putLe(end, central.size(), 4); putLe(end, offset, 4); putLe(end, 0, 2);
  file << central << end;
}
inline json archiveBlock(const fs::path& archive) { return {{"format", "zip-stored-v1"}, {"file", "runtime.zip"}, {"sha256", hash(archive)}, {"size", fs::file_size(archive)}}; }
inline std::string generationKey(const fs::path& manifest) { return hash(manifest).substr(0, 16); }

inline void archiveInstallTests(const fs::path& scratch, const fs::path& binaries) {
  const auto store = scratch / "s", install = scratch / "i", data = scratch / "d", source = scratch / "src";
  fs::create_directories(store); fs::create_directories(install / "hand-mesh"); fs::create_directories(source / "pkg/a"); fs::create_directories(source / "pkg/b");
  fs::copy_file(binaries / "mesh-fixture.exe", source / "worker.exe"); fs::copy_file(binaries / "mesh-supervisor.exe", store / "supervisor");
  std::ofstream(source / "pkg/a/__init__.py").close(); std::ofstream(source / "pkg/b/__init__.py").close();
  { std::ofstream data(source / "pkg/b/data.bin", std::ios::binary); for (int i = 0; i < 300000; ++i) data << char('a' + i % 26); }
  const std::map<std::string, fs::path> runtime{{"worker.exe", source / "worker.exe"}, {"pkg/a/__init__.py", source / "pkg/a/__init__.py"}, {"pkg/b/__init__.py", source / "pkg/b/__init__.py"}, {"pkg/b/data.bin", source / "pkg/b/data.bin"}};
  json files = json::array(); for (const auto& [name, path] : runtime) files.push_back({{"file", name}, {"sha256", hash(path)}});
  writeTestArchive(store / "archive", runtime);
  json manifest{{"version", 1}, {"owner", "workspace:fixture"}, {"id", "surface"}, {"protocolVersion", 2}, {"program", "worker.exe"}, {"cwd", "."}, {"args", {"--worker"}},
    {"supervisorSha256", hash(store / "supervisor")}, {"settingsVersion", 1}, {"settings", {{"quality", 2}}}, {"capabilities", json::array()}, {"preparationTimeoutMs", 10000},
    {"files", files}, {"archive", archiveBlock(store / "archive")}};
  const auto writeManifest = [&](const json& m) { std::ofstream(store / "mesh.json", std::ios::binary | std::ios::trunc) << m.dump(); };
  writeManifest(manifest);
  // The agent's view: each installed file is a hard link into the store.
  for (const auto& [to, from] : std::vector<std::pair<fs::path, fs::path>>{{install / "hand-mesh/mesh.json", store / "mesh.json"}, {install / "hand-mesh/runtime.zip", store / "archive"}, {install / "mesh-supervisor.exe", store / "supervisor"}})
    require(CreateHardLinkW(to.c_str(), from.c_str(), nullptr), "Hard-linked archive install fixture must be created");
  require(linkCount(install / "hand-mesh/runtime.zip") == 2, "Archive fixture must be linked");
  const auto generation = [&] { return data / "mesh" / generationKey(store / "mesh.json"); };
  const auto hello = json{{"epoch", "archive-page"}, {"protocolVersion", 2}, {"stateCapabilities", {"verification-phase-v1"}}};
  MeshLog log;
  std::shared_ptr<VerifiedRuntime> sharing;
  const auto runReady = [&](const char* expected, PackagedMesh::TestHooks hooks = {}, std::atomic<const json*>* published = nullptr) {
    log.clear(); PackagedMesh run(hooks); run.configure(data.wstring(), log.sink()); if (sharing) run.shareRuntime(sharing);
    const auto descriptor = run.start(install, meshSelection); require(!descriptor.is_null(), "Archive install must start its gateway");
    if (published) published->store(&descriptor);
    const auto began = GetTickCount64();
    while (run.status() != "Ready") {
      if (run.status().find("Skeleton fallback") == 0) throw std::runtime_error("Archive install failed: " + run.status() + "\n" + log.all());
      require(GetTickCount64() - began < 30000, "Archive install startup has a finite deadline");
      int code; request(descriptor, L"/connect", hello, &code); require(code == 200, "Consumer heartbeat during unpack"); Sleep(50);
    }
    if (published) published->store(nullptr);
    require(log.has(expected), (std::string("Expected log line: ") + expected + "\n" + log.all()).c_str());
    require(run.stop(), "Archive run must drain its owned tree");
  };
  const auto runFails = [&](const std::string& expected, PackagedMesh::TestHooks hooks = {}, const std::string& reason = "Packaged mesh runtime missing, unsafe or changed (") {
    log.clear(); PackagedMesh run(hooks); run.configure(data.wstring(), log.sink()); if (sharing) run.shareRuntime(sharing);
    const auto descriptor = run.start(install, meshSelection); require(!descriptor.is_null(), "Archive errors remain asynchronous");
    const auto began = GetTickCount64();
    while (run.status().find("Skeleton fallback") != 0) {
      require(run.status() != "Ready", "A refused archive must never reach Ready");
      require(GetTickCount64() - began < 30000, "Archive failure has a finite deadline");
      int code; request(descriptor, L"/connect", hello, &code); Sleep(50);
    }
    require(log.has("[mesh] Failed: " + reason) && log.has(expected), ("Failure must reach the host log: " + expected + "\n" + log.all()).c_str());
    require(log.all().find(utf8Path(scratch)) == std::string::npos, "Log lines must not carry absolute paths");
    require(run.stop(), "Failed archive run must leave no owned tree");
    require(!fs::exists(generation()), "A refused archive publishes no generation");
    if (fs::exists(data / "mesh")) for (const auto& entry : fs::directory_iterator(data / "mesh")) require(entry.path().filename().wstring().rfind(L".work-", 0) != 0, "A refused archive leaves no work folder");
  };

  // First start: unpack once, the copy has single-link files, and the page's loading bar shows the unpack.
  {
    std::atomic<const json*> descriptor{nullptr}; std::vector<json> seen; std::mutex seenMutex;
    PackagedMesh::TestHooks hooks;
    hooks.launchStage = [&](const char* stage) {
      if (std::string_view(stage) != "unpacked" && std::string_view(stage) != "published") return;
      const json* d = nullptr; for (int i = 0; i < 200 && !(d = descriptor.load()); ++i) Sleep(10);
      require(d != nullptr, "Descriptor must be published before the unpack ends");
      int code; const auto hi = json::parse(request(*d, L"/connect", hello, &code)); require(code == 200, "Consumer connects during unpack");
      std::lock_guard lock(seenMutex); auto state = hi["state"]; state["stage"] = stage; seen.push_back(state);
    };
    runReady("[mesh] Unpacking runtime archive: ", hooks, &descriptor);
    require(log.has(", from archive") && log.has("[mesh] Archive unpacked and verified in "), log.all().c_str());
    require(seen.size() == 2, "Both unpack stages were observed");
    // The runtime fills the host's archive share of the bar (0.35): members up to just under half of it (the supervisor
    // copy completes that half), verification of the copy the rest. The processor's reports fill the bar after it.
    for (const auto& state : seen) {
      const bool published = state["stage"] == "published";
      require(state["phase"] == "Verifying" && state["step"] == "runtime" && state["progress"].is_number(), ("Unpack progress is reported: " + state.dump()).c_str());
      const auto value = state["progress"].get<double>();
      require(published ? std::abs(value - 0.175) < 1e-9 : value > 0 && value < 0.175, ("Unpack fills half the runtime share of the loading bar: " + state.dump()).c_str());
    }
  }
  const auto copy = generation();
  for (const auto& [name, path] : runtime) require(linkCount(copy / "hand-mesh" / fs::path(name)) == 1 && hash(copy / "hand-mesh" / fs::path(name)) == hash(path), "Every unpacked file has one link and the inventory bytes");
  require(linkCount(copy / "mesh-supervisor.exe") == 1 && fileBytes(copy / "hand-mesh/mesh.json") == fileBytes(store / "mesh.json"), "The copy holds the supervisor and the exact manifest");
  require(!fs::exists(copy / "hand-mesh/runtime.zip"), "The archive itself is not part of the copy");
  std::cout << "PASS hard-linked archive install unpacks once into a single-link private copy and reaches Ready, with unpack progress on the page\n";

  // Later starts reuse the copy and never read the archive: even a broken installed archive does not matter then.
  fs::remove(install / "hand-mesh/runtime.zip"); std::ofstream(install / "hand-mesh/runtime.zip", std::ios::binary) << "not an archive";
  runReady("[mesh] Private copy reused: ");
  require(!log.has("Unpacking"), "A verified copy is reused without unpacking");
  fs::remove(install / "hand-mesh/runtime.zip"); require(CreateHardLinkW((install / "hand-mesh/runtime.zip").c_str(), (store / "archive").c_str(), nullptr), "Relink archive");
  std::ofstream(copy / "hand-mesh/pkg/b/data.bin", std::ios::app | std::ios::binary) << "TAMPERED";
  runReady("rebuilding");
  require(log.has("[mesh] Unpacking runtime archive: ") && hash(copy / "hand-mesh/pkg/b/data.bin") == hash(source / "pkg/b/data.bin"), "A changed copy is rebuilt once from the archive");
  std::cout << "PASS archive copy reuse without reading the archive, and one-time repair from the archive\n";

  // One loading bar: the runtime share first, the processor's reports in the rest, never back. The processor reports
  // 0.6 (models), then 0.2 (assets) for ever: the bar holds at 0.6 of the rest, with its step.
  {
    auto reporting = manifest; reporting["settings"]["quality"] = 5; reporting["capabilities"] = {"preparation-progress-v1"}; reporting["args"] = {"--falling-progress"};
    writeManifest(reporting);
    for (const auto& [pass, share] : std::vector<std::pair<std::string, double>>{{"first start", 0.35}, {"reuse", 0.1}}) {
      std::atomic<int> reports{0}; PackagedMesh::TestHooks hooks; hooks.progress = [&] { ++reports; };
      log.clear(); PackagedMesh run(hooks); run.configure(data.wstring(), log.sink());
      const auto descriptor = run.start(install, meshSelection); require(!descriptor.is_null(), "Reporting archive run starts");
      double last = -1; json state; const auto began = GetTickCount64();
      while (true) {
        require(run.status().find("Skeleton fallback") != 0, (run.status() + "\n" + log.all()).c_str());
        require(GetTickCount64() - began < 30000, ("Reporting archive run reaches its reports: " + pass).c_str());
        int code; state = json::parse(request(descriptor, L"/connect", hello, &code))["state"]; require(code == 200, "Consumer connects");
        if (state["progress"].is_number()) {
          const auto value = state["progress"].get<double>();
          require(value >= last, ("The loading bar never goes back (" + pass + "): " + state.dump()).c_str()); last = value;
        }
        if (reports > 10) break;
        Sleep(5);
      }
      require(log.has(pass == "reuse" ? "[mesh] Private copy reused: " : "[mesh] Unpacking runtime archive: "), log.all().c_str());
      require(std::abs(state["progress"].get<double>() - (share + (1 - share) * 0.6)) < 1e-9 && state["step"] == "models",
        ("The processor's best report fills the rest of the bar after the runtime share (" + pass + "): " + state.dump()).c_str());
      require(run.stop(), "Reporting archive run drains");
    }
    // Newer inputs retire older copies: unpack the fixture's own generation again for the tests below.
    writeManifest(manifest); runReady("[mesh] Unpacking runtime archive: ");
  }
  std::cout << "PASS one monotonic loading bar on a first start and a reuse: runtime share, then the processor's reports, never back\n";

  // A prerequisite store of an archived runtime reads the runtime files from the copy this run verified.
  {
    const std::atomic<bool> never{false};
    sharing = std::make_shared<VerifiedRuntime>(); runReady("[mesh] Private copy reused: ");
    const auto verified = sharing->wait(never);
    require(verified && fs::equivalent(*verified, copy), "An archive run publishes its verified copy for the prerequisite store");
    require(fs::exists(*verified / "hand-mesh/worker.exe") && linkCount(*verified / "hand-mesh/worker.exe") == 1, "The published copy holds the single-link runtime files");
    sharing = std::make_shared<VerifiedRuntime>(); auto fresh = manifest; fresh["settings"]["quality"] = 9; writeManifest(fresh);
    require(CreateHardLinkW((install / "hand-mesh/extra.bin").c_str(), (store / "supervisor").c_str(), nullptr), "Unexpected install file fixture");
    runFails("Unexpected mesh runtime file: hand-mesh/extra.bin"); fs::remove(install / "hand-mesh/extra.bin");
    require(!sharing->wait(never), "A refused archive run releases a waiting prerequisite store with nothing");
    // A run stopped during its unpack (page reload, navigation, Stop) does not fail the shared runtime: a waiting
    // prerequisite store keeps waiting and gets the next run's verified copy.
    sharing = std::make_shared<VerifiedRuntime>(); fresh["settings"]["quality"] = 8; writeManifest(fresh);
    std::atomic<bool> unpacking{false}, stopWaiting{false}; std::optional<fs::path> waited; std::atomic<bool> returned{false};
    std::thread waiter([&] { waited = sharing->wait(stopWaiting); returned = true; });
    struct Joined { std::thread& thread; std::atomic<bool>& stop; ~Joined() { stop = true; if (thread.joinable()) thread.join(); } } joined{waiter, stopWaiting};
    {
      PackagedMesh::TestHooks hooks; hooks.launchStage = [&](const char* stage) { if (std::string_view(stage) == "copy") { unpacking = true; Sleep(500); } };
      log.clear(); PackagedMesh run(hooks); run.configure(data.wstring(), log.sink()); run.shareRuntime(sharing);
      require(!run.start(install, meshSelection).is_null(), "Stopped archive run starts");
      const auto began = GetTickCount64(); while (!unpacking) { require(GetTickCount64() - began < 30000, "Unpack reached"); Sleep(10); }
      require(run.stop(), "Stopped archive run drains");
    }
    Sleep(300); require(!returned, "A stopped run leaves the prerequisite store waiting instead of failing it");
    runReady("[mesh] Unpacking runtime archive: ");
    waiter.join(); require(waited && fs::equivalent(*waited, generation()), "The next run's verified copy reaches the waiting store");
    sharing.reset(); writeManifest(manifest);
  }
  // The archive's own name cannot also be a runtime file: the manifest is refused before anything starts.
  {
    auto m = manifest; m["files"].push_back({{"file", "Runtime.zip"}, {"sha256", hash(store / "supervisor")}}); writeManifest(m);
    log.clear(); PackagedMesh run; run.configure(data.wstring(), log.sink());
    require(run.start(install, meshSelection).is_null() && log.has("[mesh] Failed: Packaged mesh runtime missing, unsafe or changed"), ("A runtime file named like the archive is refused\n" + log.all()).c_str());
    run.stop(); writeManifest(manifest);
  }
  std::cout << "PASS an archive run publishes its verified copy to the prerequisite store, and a runtime file named runtime.zip is refused\n";

  // Refusals: each publishes nothing. A fresh settings value gives each case its own generation.
  int quality = 10;
  const auto variant = [&](const std::function<void(json&)>& change) { auto m = manifest; m["settings"]["quality"] = ++quality; change(m); writeManifest(m); };
  const auto withArchive = [&](const std::function<void(std::string&)>& change) {
    auto bytes = fileBytes(store / "archive"); change(bytes);
    fs::remove(install / "hand-mesh/runtime.zip"); std::ofstream(store / "archive2", std::ios::binary | std::ios::trunc) << bytes;
    require(CreateHardLinkW((install / "hand-mesh/runtime.zip").c_str(), (store / "archive2").c_str(), nullptr), "Variant archive link");
    return archiveBlock(store / "archive2");
  };
  const auto restoreArchive = [&] { fs::remove(install / "hand-mesh/runtime.zip"); fs::remove(store / "archive2"); require(CreateHardLinkW((install / "hand-mesh/runtime.zip").c_str(), (store / "archive").c_str(), nullptr), "Relink archive"); };
  const auto findCentral = [](const std::string& bytes, const std::string& name) { const auto at = bytes.find(std::string("PK\x01\x02", 4)); require(at != std::string::npos, "Central directory"); const auto entry = bytes.find(name, at); require(entry != std::string::npos, "Central entry"); return entry - 46; };

  variant([](json& m) { m["archive"]["sha256"] = std::string(64, '0'); });
  runFails("Mesh archive changed)");
  variant([](json& m) { m["archive"]["size"] = m["archive"]["size"].get<uint64_t>() + 1; });
  runFails("Mesh archive changed: size");
  variant([](json& m) { for (auto& f : m["files"]) if (f["file"] == "worker.exe") f["sha256"] = std::string(64, '0'); });
  runFails("Mesh archive changed: hand-mesh/worker.exe");
  { auto block = withArchive([](std::string& b) { b[b.find("abcdefghij") + 3] ^= 1; }); variant([&](json& m) { m["archive"] = block; }); runFails("Mesh archive malformed: CRC of hand-mesh/pkg/b/data.bin"); restoreArchive(); }
  { auto block = withArchive([&](std::string& b) { b[findCentral(b, "pkg/b/data.bin") + 10] = 8; }); variant([&](json& m) { m["archive"] = block; }); runFails("Mesh archive malformed: entry must be stored with no extras"); restoreArchive(); }
  { auto block = withArchive([&](std::string& b) { b[findCentral(b, "worker.exe") + 8] |= 1; }); variant([&](json& m) { m["archive"] = block; }); runFails("Mesh archive malformed: entry must be stored with no extras"); restoreArchive(); }
  { auto block = withArchive([&](std::string& b) { b[findCentral(b, "worker.exe") + 30] = 4; }); variant([&](json& m) { m["archive"] = block; }); runFails("Mesh archive malformed: entry must be stored with no extras"); restoreArchive(); }
  { auto block = withArchive([](std::string& b) { b += "trailing"; }); variant([&](json& m) { m["archive"] = block; }); runFails("Mesh archive malformed: end record"); restoreArchive(); }
  { auto block = withArchive([](std::string& b) { b[b.find("pkg/b/data.bin") - 30 + 14] ^= 1; }); variant([&](json& m) { m["archive"] = block; }); runFails("Mesh archive malformed: local header of hand-mesh/pkg/b/data.bin"); restoreArchive(); }
  // Member set: one inventory file missing from the archive, or one extra member it does not list.
  {
    auto fewer = runtime; fewer.erase("pkg/a/__init__.py"); writeTestArchive(store / "archive3", fewer);
    fs::remove(install / "hand-mesh/runtime.zip"); require(CreateHardLinkW((install / "hand-mesh/runtime.zip").c_str(), (store / "archive3").c_str(), nullptr), "Variant archive link");
    variant([&](json& m) { m["archive"] = archiveBlock(store / "archive3"); }); runFails("Mesh archive malformed: member set differs from the inventory");
    auto more = runtime; more["../outside.bin"] = source / "pkg/b/data.bin"; fs::remove(install / "hand-mesh/runtime.zip"); fs::remove(store / "archive3"); writeTestArchive(store / "archive3", more);
    require(CreateHardLinkW((install / "hand-mesh/runtime.zip").c_str(), (store / "archive3").c_str(), nullptr), "Variant archive link");
    variant([&](json& m) { m["archive"] = archiveBlock(store / "archive3"); }); runFails("Mesh archive malformed: member set differs from the inventory");
    fs::remove(install / "hand-mesh/runtime.zip"); fs::remove(store / "archive3"); require(CreateHardLinkW((install / "hand-mesh/runtime.zip").c_str(), (store / "archive").c_str(), nullptr), "Relink archive");
  }
  // The install's hand-mesh folder holds exactly the manifest and the archive.
  variant([](json&) {});
  require(CreateHardLinkW((install / "hand-mesh/extra.bin").c_str(), (store / "supervisor").c_str(), nullptr), "Unexpected install file fixture");
  runFails("Unexpected mesh runtime file: hand-mesh/extra.bin"); fs::remove(install / "hand-mesh/extra.bin");
  // Too little free space: refused before anything is written, and a later start with space succeeds.
  { PackagedMesh::TestHooks hooks; hooks.freeBytes = [] { return uint64_t(100) << 20; }; variant([](json&) {}); runFails("Not enough disk space for the mesh runtime: need ", hooks); }
  require(log.has("free 100 MB"), log.all().c_str());
  runReady("[mesh] Unpacking runtime archive: ");
  std::cout << "PASS archive digest, size, member hash, CRC, method, flags, extras, trailing bytes, local header, member set, extra install file and disk space refusals publish nothing\n";
  // Cancellation during the unpack publishes nothing and leaves no work folder; the next start unpacks afresh.
  variant([](json&) {});
  {
    std::atomic<uint64_t> clock{100000}; PackagedMesh::TestHooks hooks; hooks.now = [&] { return clock.load(); };
    hooks.verificationLimitMs = 1000; hooks.copyAllowanceMs = 1000;
    hooks.launchStage = [&](const char* stage) { if (std::string_view(stage) == "copy") clock += 5000; };
    runFails("Mesh private copy cancelled or timed out", hooks, "Mesh verification timed out");
    require(log.has("[mesh] Unpacking runtime archive: "), "The unpack had started when it was cancelled");
  }
  runReady("[mesh] Unpacking runtime archive: ");
  std::cout << "PASS cancelled unpack publishes nothing and the next start unpacks afresh\n";

  // The archive the build's TypeScript writer made (packages/control-panel/test/zip-stored.test.ts) unpacks exactly.
  {
    const auto shared = fs::path(PACKAGED_MESH_FIXTURES) / "runtime.zip";
    const std::map<std::string, std::string> expected{{"worker.txt", "worker bytes\n"}, {"pkg/a/__init__.py", ""}, {"pkg/b/__init__.py", ""}, {"pkg/b/data.bin", std::string(600, 'z')}, {"Z-upper.txt", "upper"}};
    const auto other = scratch / "t"; fs::create_directories(other / "hand-mesh");
    fs::copy_file(shared, other / "hand-mesh/runtime.zip"); fs::copy_file(store / "supervisor", other / "mesh-supervisor.exe");
    json shared_files = json::array(); for (const auto& [name, bytes] : expected) { std::ofstream(scratch / "tmp.bin", std::ios::binary | std::ios::trunc) << bytes; shared_files.push_back({{"file", name}, {"sha256", hash(scratch / "tmp.bin")}}); }
    auto m = manifest; m["program"] = "worker.txt"; m["files"] = shared_files; m["archive"] = archiveBlock(other / "hand-mesh/runtime.zip");
    std::ofstream(other / "hand-mesh/mesh.json", std::ios::binary) << m.dump();
    log.clear(); PackagedMesh run; run.configure(data.wstring(), log.sink());
    const auto descriptor = run.start(other, meshSelection); require(!descriptor.is_null(), "Shared fixture starts");
    const auto began = GetTickCount64();
    while (!log.has("[mesh] Archive unpacked and verified in ") && run.status().find("Skeleton fallback") != 0) {
      require(GetTickCount64() - began < 30000, "Shared fixture unpack has a finite deadline");
      int code; request(descriptor, L"/connect", hello, &code); Sleep(50);
    }
    require(log.has("[mesh] Archive unpacked and verified in "), ("The writer-made archive must unpack and verify\n" + log.all()).c_str());
    const auto unpacked = data / "mesh" / generationKey(other / "hand-mesh/mesh.json") / "hand-mesh";
    for (const auto& [name, bytes] : expected) require(fileBytes(unpacked / fs::path(name)) == bytes, "Writer-made member bytes unpack exactly");
    run.stop();
    std::cout << "PASS the build writer's archive fixture unpacks and verifies byte for byte\n";
  }
  for (int i = 0; i < 100; ++i) { std::error_code error; fs::remove_all(scratch, error); if (!error) break; Sleep(50); }
}

// Synthetic first-run measurement: about `bytes` in `count` files, archived, installed as agent hard links, started twice.
inline void archiveBenchmark(const fs::path& scratch, const fs::path& binaries, size_t count, uint64_t bytes) {
  const auto store = scratch / "s", install = scratch / "i", data = scratch / "d", source = scratch / "src";
  fs::create_directories(store); fs::create_directories(install / "hand-mesh"); fs::create_directories(source);
  fs::copy_file(binaries / "mesh-fixture.exe", source / "worker.exe"); fs::copy_file(binaries / "mesh-supervisor.exe", store / "supervisor");
  std::map<std::string, fs::path> runtime{{"worker.exe", source / "worker.exe"}};
  std::mt19937_64 random(42); std::vector<char> block(1 << 20);
  const uint64_t each = bytes / count;
  for (size_t i = 0; i < count; ++i) {
    const auto name = "lib/pkg" + std::to_string(i % 97) + "/module" + std::to_string(i) + ".bin";
    const auto path = source / fs::path(name); fs::create_directories(path.parent_path());
    std::ofstream out(path, std::ios::binary);
    for (uint64_t left = each; left;) { const auto n = size_t(std::min<uint64_t>(left, block.size())); for (size_t k = 0; k < n; k += 8) { const auto v = random(); memcpy(block.data() + k, &v, std::min<size_t>(8, n - k)); } out.write(block.data(), std::streamsize(n)); left -= n; }
    runtime[name] = path;
  }
  json files = json::array(); for (const auto& [name, path] : runtime) files.push_back({{"file", name}, {"sha256", hash(path)}});
  auto began = GetTickCount64(); writeTestArchive(store / "archive", runtime);
  std::cout << "archive written: " << runtime.size() << " files, " << fs::file_size(store / "archive") << " bytes in " << GetTickCount64() - began << " ms\n";
  json manifest{{"version", 1}, {"owner", "workspace:fixture"}, {"id", "surface"}, {"protocolVersion", 2}, {"program", "worker.exe"}, {"cwd", "."}, {"args", {"--worker"}},
    {"supervisorSha256", hash(store / "supervisor")}, {"settingsVersion", 1}, {"settings", {{"quality", 2}}}, {"capabilities", json::array()}, {"preparationTimeoutMs", 10000},
    {"files", files}, {"archive", archiveBlock(store / "archive")}};
  std::ofstream(store / "mesh.json", std::ios::binary) << manifest.dump();
  for (const auto& [to, from] : std::vector<std::pair<fs::path, fs::path>>{{install / "hand-mesh/mesh.json", store / "mesh.json"}, {install / "hand-mesh/runtime.zip", store / "archive"}, {install / "mesh-supervisor.exe", store / "supervisor"}})
    require(CreateHardLinkW(to.c_str(), from.c_str(), nullptr), "Benchmark install link");
  const auto hello = json{{"epoch", "benchmark"}, {"protocolVersion", 2}, {"stateCapabilities", {"verification-phase-v1"}}};
  for (const char* pass : {"first start (unpack + verify)", "second start (reuse + verify)"}) {
    MeshLog log; PackagedMesh run; run.configure(data.wstring(), log.sink());
    began = GetTickCount64(); const auto descriptor = run.start(install, meshSelection); require(!descriptor.is_null(), "Benchmark starts");
    double last = -1; uint64_t lastPrint = 0;
    while (run.status() != "Ready") {
      require(run.status().find("Skeleton fallback") != 0, (run.status() + "\n" + log.all()).c_str());
      int code; const auto hi = json::parse(request(descriptor, L"/connect", hello, &code));
      const auto progress = hi["state"]["progress"];
      if (progress.is_number() && GetTickCount64() - lastPrint > 10000) { lastPrint = GetTickCount64(); std::cout << "  " << pass << " progress " << progress.get<double>() << " at " << lastPrint - began << " ms\n"; }
      if (progress.is_number()) { require(progress.get<double>() + 1e-9 >= last || progress.get<double>() < 0.01, "Progress does not go back during one pass"); last = progress.get<double>(); }
      Sleep(100);
    }
    std::cout << pass << ": Ready in " << GetTickCount64() - began << " ms\n" << log.all();
    require(run.stop(), "Benchmark run drains");
  }
  for (int i = 0; i < 100; ++i) { std::error_code error; fs::remove_all(scratch, error); if (!error) break; Sleep(50); }
}
