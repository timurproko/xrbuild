#pragma once
#include <memory>
#include <string>
#include <vector>
#include <functional>
namespace prerequisite { class Gate; }
class VerifiedRuntime;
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
    // Added to the verification limit when a hard-linked install needs a private copy.
    uint64_t copyAllowanceMs = 900000;
    // Free bytes reported for the private copy volume; unset uses the real volume.
    std::function<uint64_t()> freeBytes;
  };
  explicit PackagedMesh(TestHooks hooks);
  void* jobForTest() const;
#endif
  ~PackagedMesh();
  // Before start: the runtime user's app data folder for a private verified copy of a hard-linked install
  // (empty refuses such installs) and the host log for failure reasons. Neither receives the credential.
  void configure(std::wstring privateRoot, std::function<void(const std::string&)> log);
  // Before start: where this run publishes the folder it verified and runs from (or fails), for a prerequisite store of
  // an archived runtime, which cannot read runtime files from the install.
  void shareRuntime(std::shared_ptr<VerifiedRuntime> runtime);
  // Empty descriptor means skeleton fallback. All runtime paths are resolved beneath root.
  using PrerequisiteFactory = std::function<std::shared_ptr<prerequisite::Gate>(const std::wstring&, const nlohmann::json&)>;
  nlohmann::json start(const std::wstring& root, const nlohmann::json& selection, PrerequisiteFactory prerequisite = {});
  // Native page transport has no browser-reachable socket. Its owner supplies
  // an immediately revocable document-eligibility fence, checked before spawn.
  struct Response { int status = 503; std::string state, statusText; std::vector<char> body; };
  bool startBridge(const std::wstring& root, const nlohmann::json& selection, std::function<bool()> admitted, PrerequisiteFactory prerequisite = {});
  Response exchange(const std::string& route, const nlohmann::json& request);
  bool stop();
  std::string status() const;
  nlohmann::json measurements() const;
 private:
  nlohmann::json refused(const std::string& detail);
  nlohmann::json startImpl(const std::wstring&, const nlohmann::json&, bool, std::function<bool()>, PrerequisiteFactory);
  struct Impl;
  std::unique_ptr<Impl> p;
};
