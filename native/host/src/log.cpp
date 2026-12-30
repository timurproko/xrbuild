#include "log.h"

#include <windows.h>
#include <shlobj.h>
#include <winternl.h>

#include <cctype>
#include <cstdarg>
#include <cstdio>
#include <mutex>
#include <vector>

namespace {
std::mutex g_mutex;
FILE* g_file = nullptr;
LARGE_INTEGER g_freq{}, g_start{};
}  // namespace

std::wstring widen(const std::string& s) {
  if (s.empty()) return L"";
  int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0);
  std::wstring w((size_t)n, L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), w.data(), n);
  return w;
}

std::string narrow(const std::wstring& w) {
  if (w.empty()) return "";
  int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), nullptr, 0, nullptr, nullptr);
  std::string s((size_t)n, '\0');
  WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), s.data(), n, nullptr, nullptr);
  return s;
}

namespace logx {

namespace {
std::wstring exeStem() {
  wchar_t exe[MAX_PATH] = {};
  std::wstring stem = L"app-host";
  if (GetModuleFileNameW(nullptr, exe, MAX_PATH)) {
    std::wstring path = exe;
    const size_t slash = path.find_last_of(L"\\/"), dot = path.find_last_of(L'.');
    std::wstring name = path.substr(slash == std::wstring::npos ? 0 : slash + 1);
    if (dot != std::wstring::npos && dot > slash) name = name.substr(0, name.size() - (path.size() - dot));
    if (!name.empty()) stem = name;
  }
  return stem;
}

std::wstring localAppData() {
  wchar_t* base = nullptr;
  std::wstring dir;
  if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &base))) dir = base;
  CoTaskMemFree(base);
  return dir;
}

bool directoryExists(const std::wstring& path) {
  const DWORD attributes = GetFileAttributesW(path.c_str());
  return attributes != INVALID_FILE_ATTRIBUTES && (attributes & FILE_ATTRIBUTE_DIRECTORY);
}

std::vector<HANDLE> g_storageLocks;

bool safeDirectory(HANDLE handle) {
  BY_HANDLE_FILE_INFORMATION info{};
  return GetFileInformationByHandle(handle, &info) && (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) &&
      !(info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT);
}

bool matchesFinalPath(HANDLE handle, const std::wstring& path) {
  const DWORD finalSize = GetFinalPathNameByHandleW(handle, nullptr, 0, FILE_NAME_NORMALIZED | VOLUME_NAME_DOS);
  const DWORD fullSize = GetFullPathNameW(path.c_str(), 0, nullptr, nullptr);
  if (!finalSize || !fullSize) return false;
  std::wstring finalPath(finalSize, L'\0'), fullPath(fullSize, L'\0');
  const DWORD finalLength = GetFinalPathNameByHandleW(handle, finalPath.data(), finalSize, FILE_NAME_NORMALIZED | VOLUME_NAME_DOS);
  const DWORD fullLength = GetFullPathNameW(path.c_str(), fullSize, fullPath.data(), nullptr);
  if (!finalLength || finalLength >= finalSize || !fullLength || fullLength >= fullSize) return false;
  finalPath.resize(finalLength); fullPath.resize(fullLength);
  if (finalPath.rfind(L"\\\\?\\UNC\\", 0) == 0) finalPath = L"\\\\" + finalPath.substr(8);
  else if (finalPath.rfind(L"\\\\?\\", 0) == 0) finalPath.erase(0, 4);
  for (auto* value : {&finalPath, &fullPath}) {
    for (wchar_t& ch : *value) if (ch == L'/') ch = L'\\';
    while (value->size() > 3 && value->back() == L'\\') value->pop_back();
  }
  return CompareStringOrdinal(finalPath.c_str(), -1, fullPath.c_str(), -1, TRUE) == CSTR_EQUAL;
}

HANDLE lockDirectory(const std::wstring& path) {
  HANDLE handle = CreateFileW(path.c_str(), FILE_LIST_DIRECTORY | FILE_ADD_SUBDIRECTORY | FILE_READ_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                              OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
  if (handle != INVALID_HANDLE_VALUE && (!safeDirectory(handle) || !matchesFinalPath(handle, path))) {
    CloseHandle(handle);
    return INVALID_HANDLE_VALUE;
  }
  return handle;
}

HANDLE openStorageChild(HANDLE parent, const std::wstring& name, bool* created) {
  using NtCreateFileFn = NTSTATUS (NTAPI*)(PHANDLE, ACCESS_MASK, POBJECT_ATTRIBUTES, PIO_STATUS_BLOCK,
      PLARGE_INTEGER, ULONG, ULONG, ULONG, ULONG, PVOID, ULONG);
  const auto create = reinterpret_cast<NtCreateFileFn>(GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtCreateFile"));
  if (!create || name.size() > 32767) return INVALID_HANDLE_VALUE;
  UNICODE_STRING child{};
  child.Buffer = const_cast<PWSTR>(name.data());
  child.Length = static_cast<USHORT>(name.size() * sizeof(wchar_t));
  child.MaximumLength = child.Length;
  OBJECT_ATTRIBUTES attributes{};
  attributes.Length = sizeof(attributes);
  attributes.RootDirectory = parent;
  attributes.ObjectName = &child;
  attributes.Attributes = OBJ_CASE_INSENSITIVE;
  IO_STATUS_BLOCK status{};
  HANDLE handle = INVALID_HANDLE_VALUE;
  constexpr ULONG openIf = 3, directoryFile = 0x00000001, synchronous = 0x00000020, openReparsePoint = 0x00200000;
  // FILE_OPEN_IF returns the newly created directory's locked handle in the same operation as creation.
  const NTSTATUS result = create(&handle, FILE_LIST_DIRECTORY | FILE_ADD_SUBDIRECTORY | FILE_READ_ATTRIBUTES | SYNCHRONIZE, &attributes,
      &status, nullptr, FILE_ATTRIBUTE_DIRECTORY, FILE_SHARE_READ | FILE_SHARE_WRITE, openIf,
      directoryFile | synchronous | openReparsePoint, nullptr, 0);
  if (result < 0) return INVALID_HANDLE_VALUE;
  if (!safeDirectory(handle)) { CloseHandle(handle); return INVALID_HANDLE_VALUE; }
  *created = status.Information == 2;
  return handle;
}
}  // namespace

std::wstring executableStem() { return exeStem(); }

bool validDataFolder(const std::string& name) {
  if (name.empty() || name.size() > 64) return false;
  for (unsigned char c : name)
    if (c < 0x20 || std::string("\\/:*?\"<>|").find((char)c) != std::string::npos) return false;
  if (name.find_first_not_of('.') == std::string::npos || name.back() == '.' || name.back() == ' ') return false;
  std::string lower;
  for (unsigned char c : name) lower += (char)std::tolower(c);
  const std::string device = lower.substr(0, lower.find('.'));
  for (const char* reserved : {"con", "prn", "aux", "nul"}) if (device == reserved) return false;
  if (device.size() == 4 && (device.compare(0, 3, "com") == 0 || device.compare(0, 3, "lpt") == 0) && device[3] >= '0' && device[3] <= '9') return false;
  return true;
}

DataMove adoptLegacyData(const std::wstring& legacy, const std::wstring& target) {
  if (!directoryExists(legacy)) return DataMove::None;
  // Only an app's own folder moves: a folder without the host's own children may be another publisher's shared folder.
  if (!directoryExists(legacy + L"\\cef_cache") && !directoryExists(legacy + L"\\logs")) return DataMove::None;
  // Nothing is ever merged or overwritten: an existing target keeps the older data where it is.
  if (GetFileAttributesW(target.c_str()) != INVALID_FILE_ATTRIBUTES) return DataMove::Conflict;
  const size_t cut = target.find_last_of(L"\\/");
  if (cut != std::wstring::npos) SHCreateDirectoryExW(nullptr, target.substr(0, cut).c_str(), nullptr);
  // One rename of the folder: it either happens whole or leaves the old folder as it was.
  return MoveFileExW(legacy.c_str(), target.c_str(), 0) ? DataMove::Moved : DataMove::Failed;
}

std::wstring packagedDataDir(const std::wstring& base, const std::wstring& stem, const std::wstring& folder, DataMove* move) {
  const std::wstring legacy = base + L"\\" + stem;
  if (folder.empty()) { if (move) *move = DataMove::None; return legacy; }
  const std::wstring target = base + L"\\" + folder + L"\\" + stem;
  const DataMove result = adoptLegacyData(legacy, target);
  if (move) *move = result;
  // A failed move keeps the app on its old folder, so its saved choices stay in use until a later start can move them.
  return result == DataMove::Failed ? legacy : target;
}

std::wstring dataDir(const std::wstring& packageFolder, DataMove* move) {
  // The panel passes its own folder; a packaged app keeps its logs and cache in <shared folder>\<exe name>.
  if (move) *move = DataMove::None;
  wchar_t given[MAX_PATH] = {};
  const DWORD n = GetEnvironmentVariableW(L"APP_HOST_DATA_DIR", given, MAX_PATH);
  std::wstring dir = L".";
  if (n > 0 && n < MAX_PATH) dir = given;
  else {
    const std::wstring base = localAppData();
    if (!base.empty()) dir = packagedDataDir(base, exeStem(), packageFolder, move);
  }
  SHCreateDirectoryExW(nullptr, dir.c_str(), nullptr);
  return dir;
}

namespace {
bool inspectExistingStorage(const std::wstring& path, bool* empty, bool* onlyMarker, bool* hostData, bool* unityData) {
  *empty = true; *onlyMarker = true; *hostData = false; *unityData = false;
  WIN32_FIND_DATAW entry{};
  HANDLE search = FindFirstFileW((path + L"\\*").c_str(), &entry);
  if (search == INVALID_HANDLE_VALUE) return GetLastError() == ERROR_FILE_NOT_FOUND;
  do {
    const std::wstring name = entry.cFileName;
    if (name == L"." || name == L"..") continue;
    *empty = false;
    const bool marker = CompareStringOrdinal(name.c_str(), -1, L".app-storage-owner", -1, TRUE) == CSTR_EQUAL;
    if (!marker) *onlyMarker = false;
    if ((entry.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) && !(entry.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) &&
        (CompareStringOrdinal(name.c_str(), -1, L"cef_cache", -1, TRUE) == CSTR_EQUAL ||
         CompareStringOrdinal(name.c_str(), -1, L"logs", -1, TRUE) == CSTR_EQUAL)) *hostData = true;
    if (!(entry.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)) &&
        CompareStringOrdinal(name.c_str(), -1, L"Player.log", -1, TRUE) == CSTR_EQUAL) *unityData = true;
  } while (FindNextFileW(search, &entry));
  const DWORD error = GetLastError();
  FindClose(search);
  return error == ERROR_NO_MORE_FILES;
}
}

bool ownedStorageDir(const std::wstring& base, const std::wstring& group, const std::wstring& id,
                     std::wstring* result, std::string* error, bool allowLegacy, bool allowUnity) {
  result->clear();
  error->clear();
  if (!validDataFolder(narrow(group)) || !validDataFolder(narrow(id))) {
    *error = "invalid storage identity";
    return false;
  }
  std::vector<HANDLE> locks;
  const auto fail = [&](const char* reason) {
    *error = reason;
    for (HANDLE handle : locks) CloseHandle(handle);
    return false;
  };
  HANDLE root = lockDirectory(base);
  if (root == INVALID_HANDLE_VALUE) return fail("storage root is inaccessible or unsafe");
  locks.push_back(root);
  const std::wstring groupPath = base + L"\\" + group;
  bool groupCreated = false;
  HANDLE parent = openStorageChild(root, group, &groupCreated);
  if (parent == INVALID_HANDLE_VALUE) return fail("storage group is inaccessible or unsafe");
  locks.push_back(parent);
  const std::wstring leaf = groupPath + L"\\" + id;
  bool created = false;
  HANDLE directory = openStorageChild(parent, id, &created);
  if (directory == INVALID_HANDLE_VALUE) return fail("storage destination is inaccessible or unsafe");
  locks.push_back(directory);
  const std::wstring marker = leaf + L"\\.app-storage-owner";
  const std::string expected = "app-storage-v1\n" + narrow(group) + "\n" + narrow(id) + "\n";
  bool writeMarker = created;
  const bool legacy = allowLegacy && CompareStringOrdinal(group.c_str(), -1, L"Apps", -1, TRUE) == CSTR_EQUAL &&
                      CompareStringOrdinal(id.c_str(), -1, L"Host", -1, TRUE) != CSTR_EQUAL;
  HANDLE owner = CreateFileW(marker.c_str(), created ? GENERIC_READ | GENERIC_WRITE : GENERIC_READ,
                             FILE_SHARE_READ, nullptr, created ? CREATE_NEW : OPEN_EXISTING,
                             FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
  if (!created && owner == INVALID_HANDLE_VALUE && GetLastError() == ERROR_FILE_NOT_FOUND) {
    bool empty = false, onlyMarker = false, hostData = false, unityData = false;
    if (!inspectExistingStorage(leaf, &empty, &onlyMarker, &hostData, &unityData) || !(empty || (legacy && hostData) || (allowUnity && unityData)))
      return fail("storage destination is not owned by this package");
    owner = CreateFileW(marker.c_str(), GENERIC_READ | GENERIC_WRITE, FILE_SHARE_READ, nullptr, CREATE_NEW,
                        FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
    writeMarker = true;
  }
  if (owner == INVALID_HANDLE_VALUE) return fail("storage destination is not owned by this package");
  locks.push_back(owner);
  BY_HANDLE_FILE_INFORMATION info{};
  if (!GetFileInformationByHandle(owner, &info) || info.nNumberOfLinks != 1 || (info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)))
    return fail("storage ownership marker is unsafe");
  if (!writeMarker) {
    LARGE_INTEGER size{};
    if (!GetFileSizeEx(owner, &size) || size.QuadPart < 0 || size.QuadPart > 512) return fail("storage destination belongs to another package");
    std::string actual(static_cast<size_t>(size.QuadPart), '\0');
    DWORD read = 0;
    if (!ReadFile(owner, actual.data(), static_cast<DWORD>(actual.size()), &read, nullptr) || read != actual.size())
      return fail("cannot read storage ownership marker");
    if (actual.size() < expected.size() && expected.compare(0, actual.size(), actual) == 0) {
      bool empty = false, onlyMarker = false, hostData = false, unityData = false;
      if (!inspectExistingStorage(leaf, &empty, &onlyMarker, &hostData, &unityData) ||
          !(onlyMarker || (legacy && hostData) || (allowUnity && unityData)))
        return fail("storage destination belongs to another package");
      CloseHandle(owner); locks.pop_back();
      owner = CreateFileW(marker.c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING,
                          FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
      if (owner == INVALID_HANDLE_VALUE) return fail("cannot repair storage ownership marker");
      locks.push_back(owner);
      LARGE_INTEGER current{};
      if (!GetFileInformationByHandle(owner, &info) || info.nNumberOfLinks != 1 ||
          (info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)) ||
          !GetFileSizeEx(owner, &current) || current.QuadPart != size.QuadPart)
        return fail("storage ownership marker is unsafe");
      std::string again(actual.size(), '\0');
      if (!ReadFile(owner, again.data(), static_cast<DWORD>(again.size()), &read, nullptr) || read != again.size() || again != actual)
        return fail("storage ownership marker changed");
      LARGE_INTEGER start{};
      if (!SetFilePointerEx(owner, start, nullptr, FILE_BEGIN) || !SetEndOfFile(owner)) return fail("cannot repair storage ownership marker");
      writeMarker = true;
    } else {
      LARGE_INTEGER start{};
      if (!SetFilePointerEx(owner, start, nullptr, FILE_BEGIN)) return fail("cannot read storage ownership marker");
    }
  }
  if (writeMarker) {
    DWORD written = 0;
    if (!WriteFile(owner, expected.data(), static_cast<DWORD>(expected.size()), &written, nullptr) || written != expected.size() || !FlushFileBuffers(owner))
      return fail("cannot write storage ownership marker");
    CloseHandle(owner);
    locks.pop_back();
    owner = CreateFileW(marker.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING,
                        FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
    if (owner == INVALID_HANDLE_VALUE) return fail("cannot verify storage ownership marker");
    locks.push_back(owner);
    if (!GetFileInformationByHandle(owner, &info) || info.nNumberOfLinks != 1 || (info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)))
      return fail("storage ownership marker is unsafe");
  }
  LARGE_INTEGER size{};
  if (!GetFileSizeEx(owner, &size) || size.QuadPart < 1 || size.QuadPart > 512)
    return fail("storage destination belongs to another package");
  std::string actual(static_cast<size_t>(size.QuadPart), '\0');
  DWORD read = 0;
  if (!ReadFile(owner, actual.data(), static_cast<DWORD>(actual.size()), &read, nullptr) || read != actual.size() || actual.find('\0') != std::string::npos ||
      CompareStringOrdinal(widen(actual).c_str(), -1, widen(expected).c_str(), -1, TRUE) != CSTR_EQUAL)
    return fail("storage destination belongs to another package");
  // Hold directory and marker handles without delete sharing so their checked identities cannot be swapped during the run.
  g_storageLocks.insert(g_storageLocks.end(), locks.begin(), locks.end());
  *result = leaf;
  return true;
}

bool knownStorageDir(bool low, const std::wstring& group, const std::wstring& id,
                     std::wstring* result, std::string* error) {
  PWSTR base = nullptr;
  const HRESULT status = SHGetKnownFolderPath(low ? FOLDERID_LocalAppDataLow : FOLDERID_LocalAppData, 0, nullptr, &base);
  if (FAILED(status) || !base) {
    CoTaskMemFree(base);
    *error = "Windows app data folder is unavailable";
    return false;
  }
  const std::wstring root(base);
  CoTaskMemFree(base);
  return ownedStorageDir(root, group, id, result, error, !low, low);
}

std::wstring logDir(const std::wstring& data) {
  // The panel puts a run's logs in its workspace; its caches stay in the data folder.
  wchar_t given[MAX_PATH] = {};
  const DWORD n = GetEnvironmentVariableW(L"APP_HOST_LOG_DIR", given, MAX_PATH);
  return n > 0 && n < MAX_PATH ? std::wstring(given) : data + L"\\logs";
}

void open(const std::wstring& dir) {
  QueryPerformanceFrequency(&g_freq);
  QueryPerformanceCounter(&g_start);
  SHCreateDirectoryExW(nullptr, dir.c_str(), nullptr);
  std::wstring path = dir + L"\\host.log";
  MoveFileExW(path.c_str(), (path + L".prev").c_str(), MOVEFILE_REPLACE_EXISTING);
  _wfopen_s(&g_file, path.c_str(), L"wb");
}

void close() {
  std::lock_guard<std::mutex> g(g_mutex);
  if (g_file) fclose(g_file);
  g_file = nullptr;
}

void line(const char* fmt, ...) {
  char buf[4096];
  va_list ap;
  va_start(ap, fmt);
  _vsnprintf_s(buf, sizeof(buf), _TRUNCATE, fmt, ap);
  va_end(ap);
  LARGE_INTEGER now;
  QueryPerformanceCounter(&now);
  double t = g_freq.QuadPart ? double(now.QuadPart - g_start.QuadPart) / g_freq.QuadPart : 0.0;
  std::lock_guard<std::mutex> g(g_mutex);
  fprintf(stdout, "%9.3f %s\n", t, buf);
  fflush(stdout);
  if (g_file) {
    fprintf(g_file, "%9.3f %s\n", t, buf);
    fflush(g_file);
  }
}

}  // namespace logx
