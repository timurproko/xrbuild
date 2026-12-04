#pragma once
#include <memory>
#include <string>
#include <functional>
namespace prerequisite { class Gate; }
#include "json_util.h"
#ifdef PACKAGED_MESH_TESTING
#include <functional>
#include <atomic>
#endif
// Optional package-owned drawing only. No dependency on providers, camera leases or CEF.
class PackagedMesh {
 public:
  PackagedMesh();
#ifdef PACKAGED_MESH_TESTING
  // Deterministic clock/I/O seams exist only in the native test binary.
  struct TestHooks {
    std::function<uint64_t()> now;
    std::function<void(const std::atomic<bool>&)> beforeVerify;
    // Called outside the state lock. Tests may stall reserved/created/bootstrap work.
    std::function<void(const char*)> launchStage;
    std::function<void()> progress;
    uint64_t verificationLimitMs = 300000;
  };
  explicit PackagedMesh(TestHooks hooks);
#endif
  ~PackagedMesh();
  // Empty descriptor means skeleton fallback. All runtime paths are resolved beneath root.
  using PrerequisiteFactory = std::function<std::shared_ptr<prerequisite::Gate>(const std::wstring&, const nlohmann::json&)>;
  nlohmann::json start(const std::wstring& root, const nlohmann::json& selection, PrerequisiteFactory prerequisite = {});
  bool stop();
  std::string status() const;
  nlohmann::json measurements() const;
 private:
  struct Impl;
  std::unique_ptr<Impl> p;
};
