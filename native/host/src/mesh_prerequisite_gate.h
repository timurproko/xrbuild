#pragma once
#include "prerequisite_lifecycle.h"
#include <memory>
// A page may withdraw mesh eligibility, never the host-owned setup operation.
// Cancelling meshRunning releases awaitSnapshot without cancelling shared setup.
class MeshPrerequisiteGate final : public prerequisite::Gate {
 public:
  MeshPrerequisiteGate(std::shared_ptr<prerequisite::Lifecycle> owner, std::shared_ptr<std::atomic<bool>> current)
    : owner_(std::move(owner)), current_(std::move(current)) {}
  prerequisite::Json awaitSnapshot(const std::atomic<bool>& meshRunning) override {
    if (!current_->load() || stopped_) return nullptr;
    auto result = owner_->awaitSnapshot(meshRunning);
    return current_->load() && !stopped_ ? result : prerequisite::Json(nullptr);
  }
  bool eligible() const override { return current_->load() && !stopped_ && owner_->eligible(); }
  void stop() override { stopped_ = true; }
 private:
  std::shared_ptr<prerequisite::Lifecycle> owner_;
  std::shared_ptr<std::atomic<bool>> current_;
  std::atomic<bool> stopped_{false};
};
