#pragma once
// The host's machine debug topics (the channel side is channel::DebugTopics in host_channel.h):
//   core.machine  kind metrics, sampled once a second on its own thread while a client watches it: system CPU
//                 load, GPU load of the adapter the host renders on, memory and video memory in use with totals,
//                 and the used and total space of each local drive (driveCUsed, driveCTotal, driveDUsed, ...;
//                 these keys are not declared fields, since the drives are known only when sampled).
//                 A counter that cannot be read is omitted from the values (logged once); the others go on.
//   core.system   kind record, published once after start and again when the view changes; the channel replays
//                 it to clients that start watching later: screen, window, GPU, CPU, cores, memory, operating
//                 system, display provider and its current view, input providers.
// The counters themselves come from a CounterSource: the Windows one (machine_counters_win.cpp) in the host, a
// fake in tests.
#include <condition_variable>
#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <set>
#include <string>
#include <thread>
#include <utility>
#include <vector>

namespace machine {

// What reading one counter gave.
enum class Read {
  kOk,
  kNotReady,  // a rate needs a second sample: the value appears one second later, nothing is logged
  kFailed,    // the counter cannot be opened or read on this machine
};

// A local drive with a letter: its space in bytes, used being total minus free as File Explorer counts it.
struct Drive {
  char letter = 0;  // 'A'..'Z'
  uint64_t used = 0, total = 0;
};

class CounterSource {
 public:
  virtual ~CounterSource() = default;
  // Cumulative idle and total (idle + busy) CPU time of the whole system, in any unit.
  virtual Read cpuTimes(uint64_t* idle, uint64_t* total) = 0;
  virtual Read memory(uint64_t* used, uint64_t* total) = 0;  // bytes
  virtual Read gpuLoad(double* percent) = 0;                  // 0..100, the busiest engine of the adapter
  virtual Read videoMemory(uint64_t* used, uint64_t* total) = 0;  // bytes, dedicated memory of the adapter
  // The local drives in letter order, each letter once with a total above zero; none is still kOk.
  virtual Read drives(std::vector<Drive>* out) = 0;
  // Watching stopped: release whatever the source holds open (the next read opens it again).
  virtual void close() {}
};

std::string machineDeclaration();  // core.machine

// Turns counter reads into core.machine data. Not thread safe: one thread calls tick().
class MachineSampler {
 public:
  // `log` receives one line per counter the first time it fails.
  MachineSampler(CounterSource* source, std::function<void(const std::string&)> log);
  // Once a second: while `watched`, reads the counters and returns the data message; otherwise reads nothing,
  // closes the source when watching just stopped, and returns "".
  std::string tick(bool watched, double tMs);
  bool active() const { return active_; }

 private:
  std::string sample(double tMs);
  void failed(const char* counter);
  CounterSource* source_;
  std::function<void(const std::string&)> log_;
  bool active_ = false;
  bool havePrevCpu_ = false;
  uint64_t prevIdle_ = 0, prevTotal_ = 0;
  std::set<std::string> logged_;
};

// Runs a MachineSampler once a second on its own thread and publishes what it returns.
class MachineTopic {
 public:
  ~MachineTopic() { stop(); }
  void start(std::unique_ptr<CounterSource> source, std::function<bool()> watched,
             std::function<void(const std::string&)> publish, std::function<double()> now,
             std::function<void(const std::string&)> log);
  void wake();  // the watched topics changed: sample now instead of at the next second
  void stop();

 private:
  void run();
  std::unique_ptr<CounterSource> source_;
  std::unique_ptr<MachineSampler> sampler_;
  std::function<bool()> watched_;
  std::function<void(const std::string&)> publish_;
  std::function<double()> now_;
  std::mutex mutex_;
  std::condition_variable cv_;
  bool stopping_ = false, woken_ = false;
  std::thread thread_;
};

// ---- GPU performance counters (pure, tested): instances of "\GPU Engine(*)\Utilization Percentage" are named
// "pid_<n>_luid_0x<hi>_0x<lo>_phys_<n>_eng_<n>_engtype_<type>", of "\GPU Adapter Memory(*)\Dedicated Usage"
// "luid_0x<hi>_0x<lo>_phys_<n>".

// "luid_0x%08X_0x%08X" for an adapter LUID (high part, low part), as the counter instances spell it.
std::string luidKey(int32_t high, uint32_t low);
// The adapter's load as Task Manager shows it: the utilisation summed over processes per engine, the busiest
// engine, at most 100. Only instances of `luid` count ("" counts every adapter). False when none matched.
bool gpuEngineLoad(const std::vector<std::pair<std::string, double>>& instances, const std::string& luid, double* percent);
// The sum of the instances of `luid` ("" every adapter). False when none matched.
bool adapterSum(const std::vector<std::pair<std::string, double>>& instances, const std::string& luid, double* sum);

// ---- core.system

struct SystemInfo {
  int screenW = 0, screenH = 0, refreshHz = 0;  // the monitor the window is on; 0: unknown
  int windowW = 0, windowH = 0;
  std::string gpu, cpu, os;  // "": unknown
  int cores = 0;             // logical processors
  uint64_t memoryBytes = 0;  // installed (visible) memory
  std::string display, view, input;  // provider names; view "3D" or "2D"; input "none" without one
};

std::string systemDeclaration();  // core.system
std::string systemData(const SystemInfo& info, double tMs);
// "31.8 GB" (binary gigabytes, as the operating system shows memory)
std::string formatGigabytes(uint64_t bytes);

}  // namespace machine
