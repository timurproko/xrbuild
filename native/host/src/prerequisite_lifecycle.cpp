#include "prerequisite_lifecycle.h"
#include <algorithm>
namespace prerequisite {
Lifecycle::Lifecycle(Json d, Check check, Install install)
    : declaration_(declaration(d)), check_(std::move(check)), install_(std::move(install)) {}
Lifecycle::~Lifecycle() { stop(); }
void Lifecycle::accept(const Json& result, uint64_t epoch) {
  std::lock_guard lock(mutex_);
  if (!running_ || epoch != epoch_) return;
  available_ = result.value("state", "") == "available";
  if (!available_ && !asked_ && !suppressed_) prompt_ = true;
  busy_ = false;
  cv_.notify_all();
}
void Lifecycle::start() {
  std::lock_guard lock(mutex_);
  if (running_ || worker_.joinable()) throw Error("internal");
  running_ = true;
  busy_ = true;
  cancel_ = false;
  auto epoch = ++epoch_;
  worker_ = std::thread([this, epoch] {
    try {
      accept(check_(cancel_), epoch);
    } catch (...) {
      accept({{"state", "failed"}}, epoch);
    }
    for (;;) {
      std::unique_ptr<Job> job;
      {
        std::unique_lock lock(mutex_);
        cv_.wait(lock, [&] { return !running_ || queued_; });
        if (!running_) break;
        job = std::move(queued_);
        busy_ = true;
      }
      Json result;
      try {
        result = install_(job->input, cancel_, [&](const Json& p) {
          if (job->progress) {
            Json update{{"step", p.at("step")}};
            if (p.contains("percent")) update["percent"] = p.at("percent");
            job->progress(update);
          }
        });
      } catch (...) {
        result = {{"state", cancel_ ? "cancelled" : "failed"}};
      }
      // Availability after install is the backend's fresh published-store check,
      // not converter exit success. Dismissal epochs independently fence attachment.
      accept(result, epoch);
      if (job->done) try {
          job->done(result);
        } catch (...) { /* A retired view cannot end the application. */
        }
    }
  });
}
void Lifecycle::install(Bytes input, std::function<void(Json)> progress, std::function<void(Json)> done) {
  bool refused = false;
  {
    std::lock_guard lock(mutex_);
    if (!running_ || dismissed_ || busy_ || queued_)
      refused = true;
    else {
      cancel_ = false;
      queued_ = std::make_unique<Job>(Job{std::move(input), std::move(progress), done});
      busy_ = true;
      cv_.notify_all();
    }
  }
  if (refused && done) done({{"state", "failed"}});
}
void Lifecycle::cancel() {
  std::lock_guard lock(mutex_);
  suppressed_ = true;
  cancel_ = true;
  prompt_ = false;
  cv_.notify_all();
}
void Lifecycle::hide() {
  std::lock_guard lock(mutex_);
  // The shared renderer reports hide, not Cancel. Packaged native ownership
  // retires that launch and cancels work independently of the removed view.
  // Never join here: this callback also runs on the dialog/app UI thread.
  dismissed_ = true;
  suppressed_ = true;
  cancel_ = true;
  prompt_ = false;
  cv_.notify_all();
}
void Lifecycle::stop() {
  {
    std::lock_guard lock(mutex_);
    running_ = false;
    suppressed_ = true;
    cancel_ = true;
    ++epoch_;
    queued_.reset();
    cv_.notify_all();
  }
  if (worker_.joinable()) {
    CancelSynchronousIo(worker_.native_handle());
    worker_.join();
  }
  std::lock_guard lock(mutex_);
  busy_ = false;
}
bool Lifecycle::takePrompt() {
  std::lock_guard lock(mutex_);
  if (!running_ || !prompt_ || asked_ || suppressed_) return false;
  asked_ = true;
  prompt_ = false;
  return true;
}
bool Lifecycle::eligible() const {
  std::lock_guard lock(mutex_);
  return running_ && available_ && !suppressed_;
}
Json Lifecycle::state() const {
  std::lock_guard lock(mutex_);
  return {{"running", running_},
          {"available", available_},
          {"busy", busy_},
          {"suppressed", suppressed_},
          {"asked", asked_}};
}
Json Lifecycle::awaitSnapshot(const std::atomic<bool>& meshRunning) {
  for (;;) {
    uint64_t epoch;
    {
      std::unique_lock lock(mutex_);
      while (running_ && !suppressed_ && !available_ && meshRunning)
        cv_.wait_for(lock, std::chrono::milliseconds(25));
      if (!running_ || suppressed_ || !meshRunning) return nullptr;
      epoch = epoch_;
    }
    Json result;
    try {
      result = check_(cancel_);
    } catch (...) {
      result = {{"state", "failed"}};
    }
    std::lock_guard lock(mutex_);
    if (!running_ || suppressed_ || !meshRunning || epoch != epoch_) return nullptr;
    if (result.value("state", "") != "available" || !result.contains("files")) {
      available_ = false;
      if (!asked_) prompt_ = true;
      continue;
    }
    // Only private processor IPC receives this per-launch evidence. It is never
    // included in gateway state, browser host info, packages or portable reports.
    const auto& store = declaration_.at("store");
    auto files = result.at("files");
    std::sort(files.begin(), files.end(), [](const Json& a, const Json& b) {
      return a.at("file").get<std::string>() < b.at("file").get<std::string>();
    });
    const auto encoded = files.dump();
    return {{"version", 1},
            {"snapshot", randomId()},
            {"store",
             {{"schema", store.at("schema")},
              {"version", store.at("version")},
              {"compatibility", store.at("compatibility")}}},
            {"inventorySha256", hash(Bytes(encoded.begin(), encoded.end()))}};
  }
}
}  // namespace prerequisite
