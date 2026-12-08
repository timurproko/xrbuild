#pragma once
// The folder a packaged mesh runtime runs from, once the host has verified it. A mesh run publishes it; a prerequisite
// store of an archived runtime waits for it, because the install then holds only mesh.json and the archive.
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <filesystem>
#include <mutex>
#include <optional>
class VerifiedRuntime {
 public:
  // root holds hand-mesh/ and mesh-supervisor.exe, after the unchanged single-link verification passed.
  void publish(std::filesystem::path root) {
    { std::lock_guard lock(mutex_); root_ = std::move(root); failed_ = false; }
    cv_.notify_all();
  }
  // The runtime could not be verified in this run; waiters stop waiting. A later publish replaces it.
  void fail() {
    { std::lock_guard lock(mutex_); if (root_) return; failed_ = true; }
    cv_.notify_all();
  }
  // The verified root, or nothing when verification failed or cancel became true first.
  std::optional<std::filesystem::path> wait(const std::atomic<bool>& cancel) const {
    std::unique_lock lock(mutex_);
    while (!root_ && !failed_ && !cancel) cv_.wait_for(lock, std::chrono::milliseconds(100));
    return cancel ? std::nullopt : root_;
  }
 private:
  mutable std::mutex mutex_;
  mutable std::condition_variable cv_;
  std::optional<std::filesystem::path> root_;
  bool failed_ = false;
};
