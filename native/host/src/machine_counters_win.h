#pragma once
// Windows sources for the machine debug topics (see machine_topics.h).
#include <windows.h>

#include <memory>

#include "machine_topics.h"

namespace machine {

// System CPU times, memory status, the GPU performance counters of the adapter the host renders on and the local drives.
std::unique_ptr<CounterSource> windowsCounters();
// The fixed drives that have a letter: internal disks and most external ones, not removable, optical or network drives.
// In machine_drives_win.cpp, which needs only the system's own libraries, so host-tests reads the real drives too.
Read localDrives(std::vector<Drive>* out);
// The machine half of core.system: the screen `window` is on, GPU, CPU, cores, memory and operating system.
void fillMachineInfo(HWND window, SystemInfo* info);

}  // namespace machine
