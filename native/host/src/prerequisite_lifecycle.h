#pragma once
#include "prerequisite_runtime.h"
#include <condition_variable>
#include <mutex>
#include <thread>
namespace prerequisite {
class Gate {
 public:
  virtual ~Gate() = default;
  // Called only on the mesh preparation worker, never the app/input/UI thread.
  virtual Json awaitSnapshot(const std::atomic<bool>& meshRunning) = 0;
  virtual bool eligible() const = 0;
  virtual void stop() = 0;
};
class Lifecycle final : public Gate {
 public:
  using Check = std::function<Json(const std::atomic<bool>&)>;
  using Install =
      std::function<Json(const Bytes&, const std::atomic<bool>&, const std::function<void(const Json&)>&)>;
  Lifecycle(Json declaration, Check check, Install install);
  ~Lifecycle();
  void start();
  void install(Bytes, std::function<void(Json)> progress, std::function<void(Json)> done);
  void cancel();
  void hide();
  void stop() override;
  bool takePrompt();
  bool eligible() const override;
  Json awaitSnapshot(const std::atomic<bool>& meshRunning) override;
  Json state() const;
  const Json& metadata() const { return declaration_; }

 private:
  Json declaration_;
  Check check_;
  Install install_;
  mutable std::mutex mutex_;
  std::condition_variable cv_;
  std::thread worker_;
  std::atomic<bool> cancel_{false};
  bool running_ = false, available_ = false, suppressed_ = false, busy_ = false, prompt_ = false,
       asked_ = false, dismissed_ = false;
  uint64_t epoch_ = 0;
  struct Job {
    Bytes input;
    std::function<void(Json)> progress, done;
  };
  std::unique_ptr<Job> queued_;
  void accept(const Json&, uint64_t);
};
}  // namespace prerequisite
