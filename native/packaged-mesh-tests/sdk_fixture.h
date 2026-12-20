#pragma once
#include <optional>

inline void sdkLaunchFixture(const fs::path& root, const fs::path& binaries) {
  auto manifest = launchFixture(root, binaries); manifest["preparationTimeoutMs"] = 10000;
  std::ofstream(root / "hand-mesh/mesh.json") << manifest.dump();
  std::atomic<bool> reached{false}, release{false};
  const auto began = GetTickCount64();
  PackagedMesh::TestHooks hooks;
  hooks.launchStage = [&](const char* stage) {
    std::cerr << "SDK fixture " << stage << " wallMs=" << GetTickCount64() - began << '\n';
    if (std::string_view(stage) != "reserved") return;
    reached = true; const auto end = GetTickCount64() + 15000;
    while (!release && GetTickCount64() < end) Sleep(1);
    require(release, "SDK fixture launch barrier has a finite lifetime");
  };
  PackagedMesh run(hooks);
  struct Release { std::atomic<bool>& flag; ~Release() { flag = true; } } cleanup{release};
  auto descriptor = run.start(root, meshSelection);
  require(!descriptor.is_null(), "SDK fixture must start its gateway");
  awaitMesh([&] { return reached.load(); }, "SDK fixture reaches host launch barrier");
  std::cout << json({{"kind", "descriptor"}, {"runtime", descriptor}}).dump() << std::endl;
  std::string command;
  char control;
  while (readAll(&control, 1)) {
    if (control != '\n') { command += control; continue; }
    std::cerr << "SDK fixture control " << command << " wallMs=" << GetTickCount64() - began << '\n';
    if (command == "release") { release = true; std::cout << "{\"kind\":\"released\"}" << std::endl; }
    else if (command == "stop") break;
    else throw std::runtime_error("Unknown SDK fixture control");
    command.clear();
  }
  {
    // EOF can arrive before launch; only a ready fixture is known to have created all three processes.
    std::optional<FixtureProcesses> processes;
    if (run.status() == "Ready") processes.emplace(run, 3);
    release = true;
    require(run.stop(), "SDK fixture must verify owned cleanup");
    if (processes) processes->waitForExit();
  }
  fs::remove_all(root);
  std::cout << json({{"kind", "stopped"}, {"verified", true}, {"measurements", run.measurements()}}).dump() << std::endl;
}
