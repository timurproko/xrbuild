#pragma once
// Included only in the native regression runner, never the processor fixture.
#include <array>
#include <cstddef>
#include <memory>
#include <string_view>
#include <vector>

// A job's active count can reach zero while a terminated process still holds its image.
class FixtureProcesses {
  static constexpr DWORD capacity = MAXIMUM_WAIT_OBJECTS;
  using ProcessHandle = std::unique_ptr<void, decltype(&CloseHandle)>;
  std::vector<ProcessHandle> processes;
 public:
  FixtureProcesses(const PackagedMesh& run, DWORD minimum) {
    const auto job = run.jobForTest();
    struct JobProcesses { DWORD assigned, listed; ULONG_PTR pids[capacity]; } ids{};
    static_assert(offsetof(JobProcesses, pids) == offsetof(JOBOBJECT_BASIC_PROCESS_ID_LIST, ProcessIdList));
    require(job != nullptr, "Fixture process snapshot requires its own job");
    if (!QueryInformationJobObject(job, JobObjectBasicProcessIdList, &ids, sizeof(ids), nullptr))
      throw std::system_error(GetLastError(), std::system_category(), "Query fixture job process IDs");
    if (ids.listed < minimum || ids.listed != ids.assigned)
      throw std::runtime_error("Fixture job expected at least " + std::to_string(minimum) + " processes, listed " +
                               std::to_string(ids.listed) + " of " + std::to_string(ids.assigned));
    processes.reserve(ids.listed);
    for (DWORD i = 0; i < ids.listed; ++i) {
      ProcessHandle process(OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, DWORD(ids.pids[i])), CloseHandle);
      BOOL owned = FALSE;
      require(process && IsProcessInJob(process.get(), job, &owned) && owned, "Fixture process must belong to its job");
      processes.push_back(std::move(process));
    }
  }
  void waitForExit() const {
    std::array<HANDLE, capacity> handles{};
    for (size_t i = 0; i < processes.size(); ++i) handles[i] = processes[i].get();
    require(WaitForMultipleObjects(DWORD(processes.size()), handles.data(), TRUE, 5000) == WAIT_OBJECT_0,
            "Fixture process tree must exit before its images are removed");
  }
};

inline void awaitMesh(const std::function<bool()>& condition, const char* message) {
  const auto end = GetTickCount64() + 15000;
  while (!condition() && GetTickCount64() < end) Sleep(5);
  require(condition(), message);
}
inline json launchFixture(const fs::path& root, const fs::path& binaries) {
  fs::create_directories(root / "hand-mesh");
  fs::copy_file(binaries / "mesh-fixture.exe", root / "hand-mesh/worker.exe", fs::copy_options::overwrite_existing);
  fs::copy_file(binaries / "mesh-supervisor.exe", root / "mesh-supervisor.exe", fs::copy_options::overwrite_existing);
  return {{"version", 1}, {"owner", "workspace:fixture"}, {"id", "surface"}, {"protocolVersion", 2}, {"program", "worker.exe"}, {"cwd", "."}, {"args", {"--worker"}},
    {"supervisorSha256", hash(root / "mesh-supervisor.exe")}, {"settingsVersion", 1}, {"settings", {{"quality", 2}}}, {"capabilities", json::array()},
    {"preparationTimeoutMs", 1000}, {"files", json::array({{{"file", "worker.exe"}, {"sha256", hash(root / "hand-mesh/worker.exe")}}})}};
}
inline const json meshSelection{{"version", 1}, {"manifest", "hand-mesh/mesh.json"}};
inline json meshHello() { return {{"epoch", "launch-page"}, {"protocolVersion", 2}, {"stateCapabilities", {"verification-phase-v1"}}}; }
inline json emptyFrame(const json& hello, int sequence = 0) {
  return {{"type", "frame"}, {"epoch", "launch-page"}, {"version", 2}, {"runId", hello["runId"]}, {"settingsGeneration", 1},
    {"sequence", sequence}, {"revision", 0}, {"sentMs", 0}, {"sampleMs", 0}, {"hands", json::array()}};
}
struct LaunchProbe {
  std::atomic<uint64_t> clock{100000};
  std::atomic<bool> reached{false}, release{false}, retired{false};
  std::atomic<int> resumes{0}, progress{0};
  std::unique_ptr<PackagedMesh> run;
  std::thread stopper;
  bool stopped = false;
  explicit LaunchProbe(const char* stage) {
    PackagedMesh::TestHooks hooks; hooks.now = [&] { return clock.load(); };
    hooks.progress = [&] { ++progress; };
    hooks.launchStage = [&, stage](const char* value) {
      if (std::string_view(value) == "resumed") ++resumes;
      if (std::string_view(value) == "retired") retired = true;
      if (std::string_view(value) != stage) return;
      reached = true; const auto end = GetTickCount64() + 15000;
      while (!release && GetTickCount64() < end) Sleep(1);
      require(release, "Launch barrier needs bounded release");
    };
    run = std::make_unique<PackagedMesh>(std::move(hooks));
  }
  ~LaunchProbe() { release = true; if (stopper.joinable()) stopper.join(); run->stop(); }
  void stopAsync() { stopper = std::thread([&] { stopped = run->stop(); }); }
};
struct WorkerBarrier {
  std::wstring prefix, stage;
  HANDLE entered = nullptr, release = nullptr;
  explicit WorkerBarrier(const wchar_t* value) : stage(value) {
    prefix = L"Local\\mesh-launch-test-" + std::to_wstring(GetCurrentProcessId());
    const auto name = prefix + L"-" + stage;
    entered = CreateEventW(nullptr, TRUE, FALSE, (name + L"-entered").c_str());
    release = CreateEventW(nullptr, TRUE, FALSE, (name + L"-release").c_str());
    require(entered && release, "Worker barrier events must exist");
    SetEnvironmentVariableW(L"XRB_MESH_TEST_BARRIER", prefix.c_str());
  }
  ~WorkerBarrier() { SetEvent(release); CloseHandle(entered); CloseHandle(release); SetEnvironmentVariableW(L"XRB_MESH_TEST_BARRIER", nullptr); }
};
inline void launchTests(const fs::path& root, const fs::path& binaries) {
  auto manifest = launchFixture(root, binaries);
  std::ofstream(root / "hand-mesh/mesh.json") << manifest.dump();
  // OS launch stays blocked past the real SDK connect window, without spending fake time.
  {
    LaunchProbe probe("reserved"); auto descriptor = probe.run->start(root, meshSelection);
    awaitMesh([&] { return probe.reached.load(); }, "Host launch must reach barrier");
    json hello; const auto began = GetTickCount64(); int code;
    do {
      const auto at = GetTickCount64(); hello = json::parse(request(descriptor, L"/connect", meshHello(), &code));
      require(code == 200 && hello["state"]["phase"] == "Preparing", "Connect must answer Preparing while spawn is stalled");
      json state; request(descriptor, L"/frame", emptyFrame(hello), &code, &state);
      require(code == 204 && state["phase"] == "Preparing", "Heartbeat must answer while spawn is stalled");
      require(probe.run->status() == "Preparing", "Status must stay readable during launch"); probe.run->measurements();
      require(GetTickCount64() - at < 1000, "Connect, heartbeat and status must not wait on launch"); Sleep(50);
    } while (GetTickCount64() - began < 2200);
    probe.release = true;
    awaitMesh([&] { return probe.run->status() == "Ready"; }, "Released host launch must become Ready");
    const FixtureProcesses processes(*probe.run, 3);
    require(probe.run->stop(), "Released host launch tree must drain");
    processes.waitForExit();
  }
  for (const char* stage : {"reserved", "created", "bootstrap"}) for (bool expire : {false, true}) {
    LaunchProbe probe(stage); const auto descriptor = probe.run->start(root, meshSelection);
    awaitMesh([&] { return probe.reached.load(); }, "Cancellation probe must reach launch barrier");
    int code; request(descriptor, L"/connect", meshHello(), &code); require(code == 200, "Barrier must allow connection");
    if (expire) {
      probe.clock += 999; request(descriptor, L"/connect", meshHello(), &code); Sleep(60);
      require(probe.run->status() == "Preparing", "Preparation cannot expire below its boundary");
      probe.clock += 2;
      awaitMesh([&] { return probe.run->status().find("Skeleton fallback") == 0; }, "Preparation expires despite stalled create/bootstrap");
      require(probe.run->measurements()["timeoutCause"] == "preparation" && probe.run->measurements()["preparationMs"] == 1001, "Stalled host launch failure must retain exact preparation time");
    } else {
      probe.stopAsync();
      awaitMesh([&] { return probe.retired.load(); }, "Stop retirement cannot wait for stalled spawn");
      require(probe.run->status() == "Stopping", "Stop status must be readable before late creation settles");
    }
    require(probe.resumes == (std::string_view(stage) == "bootstrap" ? 1 : 0), "Cancelled unpublished generation cannot resume");
    probe.release = true;
    if (probe.stopper.joinable()) { probe.stopper.join(); require(probe.stopped, "Cancelled late spawn must drain before Stopped"); }
    else require(probe.run->stop(), "Expired late spawn must drain");
    require(probe.run->status().find("Ready") == std::string::npos, "Late creation cannot revive retired state");
  }
  // Test-only supervisor pauses on either side of contained worker creation.
  fs::copy_file(binaries / "mesh-supervisor-test.exe", root / "mesh-supervisor.exe", fs::copy_options::overwrite_existing);
  manifest["supervisorSha256"] = hash(root / "mesh-supervisor.exe");
  std::ofstream(root / "hand-mesh/mesh.json") << manifest.dump();
  for (const wchar_t* stage : {L"worker-create", L"worker-resume"}) {
    WorkerBarrier barrier(stage); LaunchProbe probe("unused"); auto descriptor = probe.run->start(root, meshSelection); int code;
    request(descriptor, L"/connect", meshHello(), &code);
    awaitMesh([&] { return WaitForSingleObject(barrier.entered, 0) == WAIT_OBJECT_0; }, "Supervisor worker barrier must be reached");
    const FixtureProcesses processes(*probe.run, std::wstring_view(stage) == L"worker-create" ? 1 : 2);
    probe.clock += 999; request(descriptor, L"/connect", meshHello(), &code); Sleep(60);
    require(probe.run->status() == "Preparing", "Worker creation alone cannot claim Ready");
    probe.clock += 2;
    awaitMesh([&] { return probe.run->status().find("Skeleton fallback") == 0; }, "Delayed worker must spend preparation allowance");
    require(probe.run->measurements()["timeoutCause"] == "preparation" && probe.run->measurements()["preparationMs"] == 1001, "Stalled supervisor worker must attribute preparation expiry");
    SetEvent(barrier.release); require(probe.run->stop(), "Expired worker generation and descendants must drain");
    processes.waitForExit();
  }
  fs::remove_all(root);
  std::cout << "PASS stalled host connect/heartbeat/status, Stop retirement, cancelled late spawn, worker-create/resume and owned drain\n";
}
