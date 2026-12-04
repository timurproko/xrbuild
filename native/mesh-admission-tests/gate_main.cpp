#include <iostream>
#include <future>
#include "mesh_prerequisite_gate.h"
using prerequisite::Json;
int main() {
  try {
    const Json launch{{"version", 1}, {"program", "fixture.exe"}, {"cwd", "."}, {"args", Json::array()}};
    Json declaration{{"version", 1}, {"id", "surface-data"},
      {"store", {{"knownFolder", "localAppData"}, {"child", "SurfaceData"}, {"schema", "surface-store"}, {"version", 1}, {"compatibility", "cpu-one"}}},
      {"texts", {{"title", "Install prerequisites"}, {"status", "Choose a local archive. It stays on this computer."}, {"fileLabel", "Surface archive"}, {"chooseLabel", "Choose file..."}}},
      {"accept", {".zip"}}, {"check", launch}, {"install", launch},
      {"limits", {{"archiveBytes", 268435456}, {"memoryBytes", 134217728}, {"scratchBytes", 805306368}, {"storeBytes", 134217728}, {"checkMs", 30000}, {"installMs", 120000}}}};
    declaration["check"]["args"] = Json::array({{{"capability", "user-store"}}});
    declaration["install"]["args"] = Json::array({{{"capability", "user-store"}}, {{"capability", "input-file"}}, {{"capability", "scratch"}}});
    auto require = [](bool value) { if (!value) throw std::runtime_error("Document prerequisite fence regression"); };
    std::atomic<bool> available{false};
    const auto checked = [&] { return Json{{"state", available ? "available" : "missing"}, {"files", Json::array()}}; };
    auto owner = std::make_shared<prerequisite::Lifecycle>(declaration,
      [&](const std::atomic<bool>&) { return checked(); },
      [&](const prerequisite::Bytes&, const std::atomic<bool>& cancel, const auto&) { require(!cancel); available = true; return checked(); });
    owner->start(); const auto deadline = GetTickCount64() + 2000;
    while (owner->state()["busy"] == true && GetTickCount64() < deadline) Sleep(5);
    auto current = std::make_shared<std::atomic<bool>>(true); std::atomic<bool> meshRunning{true};
    MeshPrerequisiteGate old(owner, current);
    auto waiting = std::async(std::launch::async, [&] { return old.awaitSnapshot(meshRunning); });
    *current = false; meshRunning = false; old.stop();
    require(waiting.wait_for(std::chrono::seconds(1)) == std::future_status::ready && waiting.get().is_null());
    require(owner->state()["running"] == true && owner->state()["suppressed"] == false);
    auto done = std::make_shared<std::promise<void>>(); owner->install({}, {}, [done](Json) { done->set_value(); });
    require(done->get_future().wait_for(std::chrono::seconds(1)) == std::future_status::ready);
    require(!old.eligible() && owner->eligible());
    auto next = std::make_shared<std::atomic<bool>>(true); meshRunning = true; MeshPrerequisiteGate fresh(owner, next);
    require(!fresh.awaitSnapshot(meshRunning).is_null()); owner->hide(); require(!fresh.eligible()); owner->stop();
    std::cout << "PASS page withdrawal preserves host setup, fresh evidence and dismissal fences\n"; return 0;
  } catch (const std::exception& e) { std::cerr << e.what() << '\n'; return 1; }
}
