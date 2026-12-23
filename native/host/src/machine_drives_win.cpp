// The local drives for core.machine: every drive letter whose root is a fixed disk, with its space.
#include "machine_counters_win.h"

#include <cwchar>

namespace machine {

Read localDrives(std::vector<Drive>* out) {
  out->clear();
  const DWORD letters = GetLogicalDrives();
  if (!letters) return Read::kFailed;
  // A drive reported without its medium would otherwise make the system show a "no disk" dialog on this thread.
  DWORD previousMode = 0;
  const bool modeSet = SetThreadErrorMode(SEM_FAILCRITICALERRORS, &previousMode);
  for (int i = 0; i < 26; i++) {
    if (!(letters & (1u << i))) continue;
    const wchar_t root[] = {wchar_t(L'A' + i), L':', L'\\', 0}, name[] = {wchar_t(L'A' + i), L':', 0};
    if (GetDriveTypeW(root) != DRIVE_FIXED) continue;
    // A substituted drive (subst P: D:\) reports as fixed with the space of the drive it names, so it would repeat that
    // drive; its device is the folder it stands for, "\??\D:", where a real drive's is "\Device\HarddiskVolume1".
    wchar_t device[MAX_PATH]{};
    if (QueryDosDeviceW(name, device, MAX_PATH) && wcsncmp(device, L"\\??\\", 4) == 0) continue;
    ULARGE_INTEGER total{}, free{};
    // A fixed drive that cannot be read, such as a locked encrypted one, is left out rather than shown empty.
    if (!GetDiskFreeSpaceExW(root, nullptr, &total, &free) || total.QuadPart == 0) continue;
    out->push_back({char('A' + i), total.QuadPart - free.QuadPart, total.QuadPart});
  }
  if (modeSet) SetThreadErrorMode(previousMode, nullptr);
  return Read::kOk;
}

}  // namespace machine
