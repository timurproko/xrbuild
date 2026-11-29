#pragma once
// Windows sources for the machine debug topics (see machine_topics.h).
#include <windows.h>

#include <memory>

#include "machine_topics.h"

namespace machine {

// System CPU times, memory status and the GPU performance counters of the adapter the host renders on.
std::unique_ptr<CounterSource> windowsCounters();
// The machine half of core.system: the screen `window` is on, GPU, CPU, cores, memory and operating system.
void fillMachineInfo(HWND window, SystemInfo* info);

}  // namespace machine
