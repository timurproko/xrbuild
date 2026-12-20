#pragma once
inline void timingTests(const fs::path& root, const fs::path& binaries) {
  auto manifest = launchFixture(root, binaries);
  std::ofstream(root / "hand-mesh/mesh.json") << manifest.dump();
  for (int mode : {0, 1, 2}) {
    std::atomic<uint64_t> clock{100000};
    PackagedMesh::TestHooks hooks; hooks.now = [&] { return clock.load(); };
    hooks.verificationLimitMs = mode == 0 ? 100 : 300000;
    hooks.beforeVerify = [&](const std::atomic<bool>& active) { while (active) Sleep(1); };
    PackagedMesh run(hooks); auto descriptor = run.start(root, meshSelection); int code;
    if (mode != 1) request(descriptor, L"/connect", meshHello(), &code);
    clock += mode == 0 ? 101 : mode == 1 ? 30001 : 2001;
    awaitMesh([&] { return run.status().find("Skeleton fallback") == 0; }, "Independent verification/consumer budget must expire");
    const auto metrics = run.measurements();
    require(metrics["timeoutCause"] == (mode == 0 ? "verification" : mode == 1 ? "initial-consumer" : "active-consumer"), "Exact verification/consumer timeout attribution");
    require(metrics["failurePhase"] == "Verifying" && metrics["preparationMs"] == 0 && metrics["consumerAdmitted"] == (mode != 1), "Unentered preparation is zero, consumer admission explicit");
    clock += 10000; require(run.stop() && run.measurements() == metrics, "Failure snapshot survives clock changes and Stop");
  }
  {
    std::atomic<uint64_t> clock{100000}; std::atomic<bool> releaseVerify{false}, launchReached{false}, releaseLaunch{false};
    PackagedMesh::TestHooks hooks; hooks.now = [&] { return clock.load(); };
    hooks.beforeVerify = [&](const std::atomic<bool>& active) { while (active && !releaseVerify) Sleep(1); };
    hooks.launchStage = [&](const char* stage) {
      if (std::string_view(stage) != "reserved") return;
      launchReached = true; const auto end = GetTickCount64() + 15000;
      while (!releaseLaunch && GetTickCount64() < end) Sleep(1);
    };
    PackagedMesh run(hooks);
    // Release before run destruction even when an assertion throws.
    struct Release { std::atomic<bool>& a; std::atomic<bool>& b; ~Release() { a = true; b = true; } } cleanup{releaseVerify, releaseLaunch};
    auto descriptor = run.start(root, meshSelection); int code;
    for (int i = 0; i < 35; ++i) { clock += 1000; request(descriptor, L"/connect", meshHello(), &code); }
    require(run.status() == "Verifying", "Long verification must remain independently budgeted");
    releaseVerify = true; awaitMesh([&] { return launchReached.load(); }, "Long verification reaches cold launch barrier");
    require(run.measurements()["verificationMs"] == 35000 && run.measurements()["preparationMs"] == 0, "Preparation starts only after hashes");
    clock += 999; request(descriptor, L"/connect", meshHello(), &code); Sleep(60);
    require(run.status() == "Preparing", "Full preparation allowance is independent of verification");
    clock += 2;
    awaitMesh([&] { return run.measurements()["timeoutCause"] == "preparation"; }, "Stalled launch must attribute preparation expiry");
    const auto metrics = run.measurements();
    require(metrics["verificationMs"] == 35000 && metrics["preparationMs"] == 1001 && metrics["consumerMs"] == 2 && metrics["failurePhase"] == "Preparing", "Failure retains exact elapsed phases and heartbeat age before Ready");
    releaseLaunch = true; clock += 9000;
    require(run.stop() && run.measurements() == metrics, "Late cancelled create cannot mutate original failure measurements");
  }
  {
    auto delayed = manifest; delayed["settings"] = {{"delayMs", 4000}};
    std::ofstream(root / "hand-mesh/mesh.json") << delayed.dump();
    LaunchProbe probe("unused"); auto descriptor = probe.run->start(root, meshSelection); int code;
    const auto hello = json::parse(request(descriptor, L"/connect", meshHello(), &code));
    awaitMesh([&] { return probe.run->status() == "Ready"; }, "Frame deadline probe requires acknowledged Ready");
    const FixtureProcesses processes(*probe.run, 3);
    auto frame = emptyFrame(hello); json points = json::array(); for (int i = 0; i < 21; ++i) points.push_back({0, 0, 0});
    frame["hands"] = json::array({{{"id", 1}, {"handedness", "left"}, {"keypoints", points}}});
    request(descriptor, L"/frame", frame, &code); require(code == 204, "In-flight frame stays outstanding beyond response allowance");
    probe.clock += 1999; request(descriptor, L"/connect", meshHello(), &code); probe.clock += 2;
    awaitMesh([&] { return probe.run->measurements()["timeoutCause"] == "frame"; }, "Frame timeout must remain distinct from refreshed consumer lease");
    const auto metrics = probe.run->measurements();
    require(metrics["frameMs"] == 2001 && metrics["consumerMs"] == 2 && metrics["failurePhase"] == "Ready", "Frame and consumer clocks are independently attributed");
    require(probe.run->stop(), "Frame timeout drains worker and descendant");
    processes.waitForExit();
  }
  fs::remove_all(root); std::cout << "PASS exact timeout causes, pre-Ready elapsed phases, independent consumer/frame clocks and frozen failure snapshots\n";
}
