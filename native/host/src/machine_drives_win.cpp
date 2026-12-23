// The local drives for core.machine: every volume that a fixed drive letter of its own reaches, with its space.
#include "machine_counters_win.h"

#include <cwchar>
#include <cwctype>
#include <set>

namespace machine {

namespace {

// The first drive letter among a volume's mount points ("D:\", then folders such as "C:\mnt\data\"), 0 for none.
char firstVolumeLetter(const std::wstring& volume) {
  std::vector<wchar_t> paths(MAX_PATH);
  DWORD needed = 0;
  if (!GetVolumePathNamesForVolumeNameW(volume.c_str(), paths.data(), DWORD(paths.size()), &needed)) {
    if (GetLastError() != ERROR_MORE_DATA) return 0;
    paths.assign(needed, 0);
    if (!GetVolumePathNamesForVolumeNameW(volume.c_str(), paths.data(), DWORD(paths.size()), &needed)) return 0;
  }
  for (const wchar_t* p = paths.data(); *p; p += wcslen(p) + 1)
    if (wcslen(p) == 3 && p[1] == L':' && p[2] == L'\\' && iswalpha(p[0])) return char(towupper(p[0]));
  return 0;
}

}  // namespace

std::vector<Drive> distinctVolumes(const std::vector<DriveLetter>& letters) {
  std::vector<Drive> out;
  std::set<std::wstring> listed;
  for (const DriveLetter& d : letters) {
    // subst P: D:\ names the folder it stands for, "\??\D:", where a volume's letter names "\Device\HarddiskVolume1".
    if (d.device.rfind(L"\\??\\", 0) == 0) continue;
    // Any other alias, such as a second letter given to D:'s volume, reaches a volume whose own letter is another.
    if (d.volumeLetter && d.volumeLetter != d.letter) continue;
    // A volume the mount manager gives no letter is still listed once, under the first letter that reaches it.
    const std::wstring& identity = d.volume.empty() ? d.device : d.volume;
    if (!identity.empty() && !listed.insert(identity).second) continue;
    out.push_back({d.letter, d.used, d.total});
  }
  return out;
}

Read localDrives(std::vector<Drive>* out) {
  out->clear();
  const DWORD letters = GetLogicalDrives();
  if (!letters) return Read::kFailed;
  // A drive reported without its medium would otherwise make the system show a "no disk" dialog on this thread.
  DWORD previousMode = 0;
  const bool modeSet = SetThreadErrorMode(SEM_FAILCRITICALERRORS, &previousMode);
  std::vector<DriveLetter> fixed;
  for (int i = 0; i < 26; i++) {
    if (!(letters & (1u << i))) continue;
    const wchar_t root[] = {wchar_t(L'A' + i), L':', L'\\', 0}, name[] = {wchar_t(L'A' + i), L':', 0};
    if (GetDriveTypeW(root) != DRIVE_FIXED) continue;
    ULARGE_INTEGER total{}, free{};
    // A fixed drive that cannot be read, such as a locked encrypted one, is left out rather than shown empty.
    if (!GetDiskFreeSpaceExW(root, nullptr, &total, &free) || total.QuadPart == 0) continue;
    DriveLetter d;
    d.letter = char('A' + i), d.used = total.QuadPart - free.QuadPart, d.total = total.QuadPart;
    wchar_t device[MAX_PATH]{}, volume[MAX_PATH]{};
    if (QueryDosDeviceW(name, device, MAX_PATH)) d.device = device;
    if (GetVolumeNameForVolumeMountPointW(root, volume, MAX_PATH)) d.volume = volume, d.volumeLetter = firstVolumeLetter(d.volume);
    fixed.push_back(std::move(d));
  }
  if (modeSet) SetThreadErrorMode(previousMode, nullptr);
  *out = distinctVolumes(fixed);
  return Read::kOk;
}

}  // namespace machine
