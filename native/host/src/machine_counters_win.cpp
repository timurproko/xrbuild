// The Windows counter source for core.machine and the machine half of core.system. System-wide figures, as Task
// Manager shows them: CPU from the system idle and busy times, memory from the memory status, GPU load and video
// memory from the operating system's GPU performance counters of the adapter the host renders on, drives from
// localDrives(). No vendor library. Counters are opened by their English (language-neutral) paths.
#include "machine_counters_win.h"

#include <windows.h>
#include <dxgi1_6.h>
#include <pdh.h>
#include <pdhmsg.h>
#include <wrl/client.h>

#include <vector>

#include "presenter.h"

#pragma comment(lib, "pdh.lib")

namespace machine {

using Microsoft::WRL::ComPtr;

static std::string narrowUtf8(const wchar_t* s) {
  if (!s || !*s) return "";
  const int n = WideCharToMultiByte(CP_UTF8, 0, s, -1, nullptr, 0, nullptr, nullptr);
  std::string out(n > 0 ? n - 1 : 0, '\0');
  if (n > 1) WideCharToMultiByte(CP_UTF8, 0, s, -1, out.data(), n, nullptr, nullptr);
  return out;
}

static std::string trim(std::string s) {
  while (!s.empty() && (s.back() == ' ' || s.back() == '\t')) s.pop_back();
  size_t i = 0;
  while (i < s.size() && (s[i] == ' ' || s[i] == '\t')) i++;
  return s.substr(i);
}

// The adapter the host renders on (the one Chromium is told to use), or the default one.
static bool renderAdapter(LUID* luid, std::string* name, uint64_t* dedicated) {
  ComPtr<IDXGIFactory4> factory;
  if (FAILED(CreateDXGIFactory1(IID_PPV_ARGS(&factory)))) return false;
  ComPtr<IDXGIAdapter1> adapter;
  LUID chosen{};
  if (highPerformanceAdapter(&chosen)) factory->EnumAdapterByLuid(chosen, IID_PPV_ARGS(&adapter));
  if (!adapter && FAILED(factory->EnumAdapters1(0, &adapter))) return false;
  DXGI_ADAPTER_DESC1 d{};
  if (FAILED(adapter->GetDesc1(&d))) return false;
  if (luid) *luid = d.AdapterLuid;
  if (name) *name = trim(narrowUtf8(d.Description));
  if (dedicated) *dedicated = d.DedicatedVideoMemory;
  return true;
}

namespace {

class WindowsCounters : public CounterSource {
 public:
  WindowsCounters() {
    LUID luid{};
    uint64_t dedicated = 0;
    if (renderAdapter(&luid, nullptr, &dedicated)) {
      luid_ = luidKey(luid.HighPart, luid.LowPart);
      videoTotal_ = dedicated;
    }
  }
  ~WindowsCounters() override { close(); }

  Read cpuTimes(uint64_t* idle, uint64_t* total) override {
    FILETIME i{}, k{}, u{};
    if (!GetSystemTimes(&i, &k, &u)) return Read::kFailed;
    auto v = [](const FILETIME& f) { return (uint64_t(f.dwHighDateTime) << 32) | f.dwLowDateTime; };
    *idle = v(i);
    *total = v(k) + v(u);  // kernel time includes idle time
    return Read::kOk;
  }

  Read memory(uint64_t* used, uint64_t* total) override {
    MEMORYSTATUSEX m{sizeof(m)};
    if (!GlobalMemoryStatusEx(&m)) return Read::kFailed;
    *total = m.ullTotalPhys;
    *used = m.ullTotalPhys - m.ullAvailPhys;
    return Read::kOk;
  }

  Read gpuLoad(double* percent) override {
    collect();
    if (!engines_) return Read::kFailed;
    std::vector<std::pair<std::string, double>> items;
    const PDH_STATUS s = read(engines_, &items);
    if (s == PDH_INVALID_DATA || s == PDH_CSTATUS_INVALID_DATA || s == PDH_NO_DATA || collections_ < 2) return Read::kNotReady;
    if (s != ERROR_SUCCESS) return Read::kFailed;
    // No instance of the adapter yet: nothing ran on it (idle), not a failure.
    if (!gpuEngineLoad(items, luid_, percent)) *percent = 0;
    return Read::kOk;
  }

  Read videoMemory(uint64_t* used, uint64_t* total) override {
    // gpuLoad() collected this second's sample.
    if (!adapterMemory_) return Read::kFailed;
    std::vector<std::pair<std::string, double>> items;
    const PDH_STATUS s = read(adapterMemory_, &items);
    if (s == PDH_INVALID_DATA || s == PDH_CSTATUS_INVALID_DATA || s == PDH_NO_DATA) return Read::kNotReady;
    if (s != ERROR_SUCCESS) return Read::kFailed;
    double sum = 0;
    if (!adapterSum(items, luid_, &sum)) return Read::kFailed;
    *used = uint64_t(sum);
    *total = videoTotal_;
    return Read::kOk;
  }

  Read drives(std::vector<Drive>* out) override { return localDrives(out); }

  void close() override {
    if (query_) PdhCloseQuery(query_);
    query_ = nullptr, engines_ = nullptr, adapterMemory_ = nullptr, opened_ = false, collections_ = 0;
  }

 private:
  // Opens the query on first use after watching started, then collects one sample per call.
  void collect() {
    if (!opened_) {
      opened_ = true;
      if (PdhOpenQueryW(nullptr, 0, &query_) != ERROR_SUCCESS) {
        query_ = nullptr;
        return;
      }
      if (PdhAddEnglishCounterW(query_, L"\\GPU Engine(*)\\Utilization Percentage", 0, &engines_) != ERROR_SUCCESS) engines_ = nullptr;
      if (PdhAddEnglishCounterW(query_, L"\\GPU Adapter Memory(*)\\Dedicated Usage", 0, &adapterMemory_) != ERROR_SUCCESS)
        adapterMemory_ = nullptr;
    }
    if (query_ && PdhCollectQueryData(query_) == ERROR_SUCCESS) collections_++;
  }

  static PDH_STATUS read(PDH_HCOUNTER counter, std::vector<std::pair<std::string, double>>* out) {
    DWORD bytes = 0, count = 0;
    PDH_STATUS s = PdhGetFormattedCounterArrayW(counter, PDH_FMT_DOUBLE | PDH_FMT_NOCAP100, &bytes, &count, nullptr);
    if (s != PDH_MORE_DATA) return s == ERROR_SUCCESS ? PDH_NO_DATA : s;
    std::vector<uint8_t> buffer(bytes);
    auto* items = reinterpret_cast<PDH_FMT_COUNTERVALUE_ITEM_W*>(buffer.data());
    s = PdhGetFormattedCounterArrayW(counter, PDH_FMT_DOUBLE | PDH_FMT_NOCAP100, &bytes, &count, items);
    if (s != ERROR_SUCCESS) return s;
    out->reserve(count);
    for (DWORD i = 0; i < count; i++)
      if (items[i].FmtValue.CStatus == PDH_CSTATUS_VALID_DATA || items[i].FmtValue.CStatus == PDH_CSTATUS_NEW_DATA)
        out->emplace_back(narrowUtf8(items[i].szName), items[i].FmtValue.doubleValue);
    return ERROR_SUCCESS;
  }

  std::string luid_;
  uint64_t videoTotal_ = 0;
  PDH_HQUERY query_ = nullptr;
  PDH_HCOUNTER engines_ = nullptr, adapterMemory_ = nullptr;
  bool opened_ = false;
  int collections_ = 0;
};

}  // namespace

std::unique_ptr<CounterSource> windowsCounters() { return std::make_unique<WindowsCounters>(); }

static std::string cpuName() {
  wchar_t name[256]{};
  DWORD size = sizeof(name);
  if (RegGetValueW(HKEY_LOCAL_MACHINE, L"HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0", L"ProcessorNameString",
                   RRF_RT_REG_SZ, nullptr, name, &size) != ERROR_SUCCESS)
    return "";
  return trim(narrowUtf8(name));
}

static std::string osName() {
  using RtlGetVersionFn = LONG(WINAPI*)(OSVERSIONINFOW*);
  auto fn = reinterpret_cast<RtlGetVersionFn>(GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "RtlGetVersion"));
  OSVERSIONINFOW v{sizeof(v)};
  if (!fn || fn(&v) != 0) return "";
  // Windows 11 still reports 10.0; build 22000 is its first.
  const unsigned major = v.dwMajorVersion == 10 && v.dwBuildNumber >= 22000 ? 11 : v.dwMajorVersion;
  return "Windows " + std::to_string(major) + " (build " + std::to_string(v.dwBuildNumber) + ")";
}

void fillMachineInfo(HWND window, SystemInfo* info) {
  if (window) {
    MONITORINFOEXW mi{};
    mi.cbSize = sizeof(mi);
    if (GetMonitorInfoW(MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST), &mi)) {
      DEVMODEW mode{};
      mode.dmSize = sizeof(mode);
      if (EnumDisplaySettingsW(mi.szDevice, ENUM_CURRENT_SETTINGS, &mode)) {
        info->screenW = int(mode.dmPelsWidth), info->screenH = int(mode.dmPelsHeight);
        if (mode.dmDisplayFrequency > 1) info->refreshHz = int(mode.dmDisplayFrequency);
      } else {
        info->screenW = mi.rcMonitor.right - mi.rcMonitor.left, info->screenH = mi.rcMonitor.bottom - mi.rcMonitor.top;
      }
    }
  }
  renderAdapter(nullptr, &info->gpu, nullptr);
  info->cpu = cpuName();
  info->cores = int(GetActiveProcessorCount(ALL_PROCESSOR_GROUPS));
  MEMORYSTATUSEX m{sizeof(m)};
  if (GlobalMemoryStatusEx(&m)) info->memoryBytes = m.ullTotalPhys;
  info->os = osName();
}

}  // namespace machine
