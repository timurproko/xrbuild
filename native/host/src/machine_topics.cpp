#include "machine_topics.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <map>

#include "json_util.h"

namespace machine {

using nlohmann::json;

static std::string dumpJson(const json& j) { return j.dump(-1, ' ', false, json::error_handler_t::replace); }

static json field(const char* key, const char* label, const char* unit) {
  json f{{"key", key}, {"label", label}};
  if (unit) f["unit"] = unit;
  return f;
}

std::string machineDeclaration() {
  json cpu = field("cpu", "CPU", "%"), gpu = field("gpu", "GPU", "%");
  for (json* f : {&cpu, &gpu}) (*f)["good"] = 70, (*f)["warn"] = 90, (*f)["max"] = 100;
  return dumpJson(json{{"op", "declare"},
                       {"topic", "core.machine"},
                       {"title", "Machine"},
                       {"group", "Performance"},
                       {"kind", "metrics"},
                       {"fields", json::array({cpu, gpu, field("memoryUsed", "Memory", "B"), field("memoryTotal", "Memory total", "B"),
                                               field("videoMemoryUsed", "Video memory", "B"),
                                               field("videoMemoryTotal", "Video memory total", "B")})}});
}

static json rounded(double v, double scale) {
  if (!std::isfinite(v)) return nullptr;
  return std::round(v * scale) / scale;
}

MachineSampler::MachineSampler(CounterSource* source, std::function<void(const std::string&)> log)
    : source_(source), log_(std::move(log)) {}

void MachineSampler::failed(const char* counter) {
  if (!logged_.insert(counter).second || !log_) return;
  log_(std::string("[debug] core.machine: cannot read ") + counter + "; it is shown as unavailable");
}

std::string MachineSampler::tick(bool watched, double tMs) {
  if (!watched) {
    if (active_) {
      active_ = false;
      havePrevCpu_ = false;
      source_->close();
    }
    return "";
  }
  active_ = true;
  return sample(tMs);
}

std::string MachineSampler::sample(double tMs) {
  json values = json::object();
  uint64_t idle = 0, total = 0;
  switch (source_->cpuTimes(&idle, &total)) {
    case Read::kOk:
      // Load over the last interval; the first sample only starts it.
      if (havePrevCpu_ && total > prevTotal_ && idle >= prevIdle_) {
        const double busy = double(total - prevTotal_) - double(idle - prevIdle_);
        values["cpu"] = rounded(std::clamp(busy * 100.0 / double(total - prevTotal_), 0.0, 100.0), 10);
      }
      havePrevCpu_ = true, prevIdle_ = idle, prevTotal_ = total;
      break;
    case Read::kNotReady: break;
    case Read::kFailed: havePrevCpu_ = false, failed("CPU load"); break;
  }
  double gpu = 0;
  switch (source_->gpuLoad(&gpu)) {
    case Read::kOk: values["gpu"] = rounded(std::clamp(gpu, 0.0, 100.0), 10); break;
    case Read::kNotReady: break;
    case Read::kFailed: failed("GPU load"); break;
  }
  uint64_t used = 0, size = 0;
  switch (source_->memory(&used, &size)) {
    case Read::kOk: values["memoryUsed"] = used, values["memoryTotal"] = size; break;
    case Read::kNotReady: break;
    case Read::kFailed: failed("memory"); break;
  }
  used = 0, size = 0;
  switch (source_->videoMemory(&used, &size)) {
    case Read::kOk:
      values["videoMemoryUsed"] = used;
      if (size > 0) values["videoMemoryTotal"] = size;
      break;
    case Read::kNotReady: break;
    case Read::kFailed: failed("video memory"); break;
  }
  std::vector<Drive> drives;
  switch (source_->drives(&drives)) {
    case Read::kOk:
      for (const Drive& d : drives) {
        const std::string key = std::string("drive") + d.letter;
        values[key + "Used"] = d.used, values[key + "Total"] = d.total;
      }
      break;
    case Read::kNotReady: break;
    case Read::kFailed: failed("drives"); break;
  }
  return dumpJson(json{{"op", "data"}, {"topic", "core.machine"}, {"t", rounded(tMs, 10)}, {"values", values}});
}

void MachineTopic::start(std::unique_ptr<CounterSource> source, std::function<bool()> watched,
                         std::function<void(const std::string&)> publish, std::function<double()> now,
                         std::function<void(const std::string&)> log) {
  stop();
  source_ = std::move(source);
  sampler_ = std::make_unique<MachineSampler>(source_.get(), std::move(log));
  watched_ = std::move(watched);
  publish_ = std::move(publish);
  now_ = std::move(now);
  stopping_ = false;
  woken_ = false;
  thread_ = std::thread([this] { run(); });
}

void MachineTopic::wake() {
  {
    std::lock_guard<std::mutex> g(mutex_);
    woken_ = true;
  }
  cv_.notify_one();
}

void MachineTopic::stop() {
  {
    std::lock_guard<std::mutex> g(mutex_);
    stopping_ = true;
  }
  cv_.notify_one();
  if (thread_.joinable()) thread_.join();
  if (sampler_) sampler_->tick(false, 0);
  sampler_.reset();
  source_.reset();
}

void MachineTopic::run() {
  using clock = std::chrono::steady_clock;
  auto next = clock::now();
  for (;;) {
    {
      std::unique_lock<std::mutex> lock(mutex_);
      cv_.wait_until(lock, next, [this] { return stopping_ || woken_; });
      if (stopping_) return;
      // A watch change that does not start watching (or one while already sampling) keeps the 1 s rhythm.
      const bool woke = woken_;
      woken_ = false;
      if (woke && clock::now() < next && (sampler_->active() || !watched_())) continue;
    }
    next = clock::now() + std::chrono::seconds(1);
    const std::string data = sampler_->tick(watched_(), now_());
    if (!data.empty()) publish_(data);
  }
}

// ---- GPU counter instances

std::string luidKey(int32_t high, uint32_t low) {
  char buf[40];
  snprintf(buf, sizeof(buf), "luid_0x%08X_0x%08X", (unsigned)high, (unsigned)low);
  return buf;
}

// The instance's "luid_..." part up to `end` (exclusive), or "" when it has none.
static std::string luidPart(const std::string& name, const char* end) {
  const size_t at = name.find("luid_");
  if (at == std::string::npos) return "";
  const size_t stop = end ? name.find(end, at) : std::string::npos;
  return name.substr(at, stop == std::string::npos ? std::string::npos : stop - at);
}

static bool ofAdapter(const std::string& name, const std::string& luid) {
  const std::string part = luidPart(name, "_phys_");
  return !part.empty() && (luid.empty() || part == luid);
}

bool gpuEngineLoad(const std::vector<std::pair<std::string, double>>& instances, const std::string& luid, double* percent) {
  std::map<std::string, double> engines;  // "luid_..._phys_<n>_eng_<n>" -> summed utilisation
  for (const auto& [name, value] : instances) {
    if (!ofAdapter(name, luid) || !std::isfinite(value)) continue;
    engines[luidPart(name, "_engtype_")] += value;
  }
  if (engines.empty()) return false;
  double busiest = 0;
  for (const auto& [engine, value] : engines) busiest = std::max(busiest, value);
  *percent = std::clamp(busiest, 0.0, 100.0);
  return true;
}

bool adapterSum(const std::vector<std::pair<std::string, double>>& instances, const std::string& luid, double* sum) {
  bool any = false;
  double total = 0;
  for (const auto& [name, value] : instances) {
    if (!ofAdapter(name, luid) || !std::isfinite(value)) continue;
    total += value;
    any = true;
  }
  if (any) *sum = total;
  return any;
}

// ---- core.system

std::string systemDeclaration() {
  return dumpJson(json{{"op", "declare"},
                       {"topic", "core.system"},
                       {"title", "System"},
                       {"group", "Performance"},
                       {"kind", "record"},
                       {"fields", json::array({field("screen", "Screen", nullptr), field("window", "Window", nullptr),
                                               field("gpu", "GPU", nullptr), field("cpu", "CPU", nullptr),
                                               field("cores", "Cores", nullptr), field("memory", "Memory", nullptr),
                                               field("os", "System", nullptr), field("display", "Display", nullptr),
                                               field("view", "View", nullptr), field("input", "Input", nullptr)})}});
}

std::string formatGigabytes(uint64_t bytes) {
  char buf[32];
  snprintf(buf, sizeof(buf), "%.1f GB", double(bytes) / (1024.0 * 1024.0 * 1024.0));
  return buf;
}

std::string systemData(const SystemInfo& s, double tMs) {
  auto text = [](const std::string& v) { return v.empty() ? json(nullptr) : json(v); };
  auto size = [](int w, int h) { return w > 0 && h > 0 ? json(std::to_string(w) + "x" + std::to_string(h)) : json(nullptr); };
  json values;
  json screen = size(s.screenW, s.screenH);
  if (screen.is_string() && s.refreshHz > 0) screen = screen.get<std::string>() + " @ " + std::to_string(s.refreshHz) + " Hz";
  values["screen"] = screen;
  values["window"] = size(s.windowW, s.windowH);
  values["gpu"] = text(s.gpu);
  values["cpu"] = text(s.cpu);
  values["cores"] = s.cores > 0 ? json(s.cores) : json(nullptr);
  values["memory"] = s.memoryBytes > 0 ? json(formatGigabytes(s.memoryBytes)) : json(nullptr);
  values["os"] = text(s.os);
  values["display"] = text(s.display);
  values["view"] = text(s.view);
  values["input"] = text(s.input);
  return dumpJson(json{{"op", "data"}, {"topic", "core.system"}, {"t", rounded(tMs, 10)}, {"values", values}});
}

}  // namespace machine
