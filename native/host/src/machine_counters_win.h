#pragma once
// Windows sources for the machine debug topics (see machine_topics.h).
#include <windows.h>

#include <memory>
#include <string>
#include <vector>

#include "machine_topics.h"

namespace machine {

// System CPU times, memory status, the GPU performance counters of the adapter the host renders on and the local drives.
std::unique_ptr<CounterSource> windowsCounters();
// The fixed drives that have a letter, each volume once: internal disks and most external ones, not removable, optical
// or network drives, and no subst or other alias letter. In machine_drives_win.cpp, which needs only the system's own
// libraries, so host-tests reads the real drives too.
Read localDrives(std::vector<Drive>* out);

// A fixed drive letter as the system reports it, before aliases are left out.
struct DriveLetter {
  char letter = 0;
  std::wstring device;    // what the letter names: "\Device\HarddiskVolume1" for a volume, "\??\D:" for a subst
  std::wstring volume;    // "\\?\Volume{...}\", empty when the system gives the letter none
  char volumeLetter = 0;  // the first drive letter the mount manager lists for that volume, 0 for none
  uint64_t used = 0, total = 0;
};
// The letters in their order, each volume once under its own letter: a subst letter, a letter whose volume has another
// letter of its own and a second letter for an already listed volume or device are left out.
std::vector<Drive> distinctVolumes(const std::vector<DriveLetter>& letters);
// The machine half of core.system: the screen `window` is on, GPU, CPU, cores, memory and operating system.
void fillMachineInfo(HWND window, SystemInfo* info);

}  // namespace machine
