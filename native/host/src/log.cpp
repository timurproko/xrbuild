#include "log.h"

#include <windows.h>
#include <shlobj.h>
#include <winternl.h>

#include <algorithm>
#include <cctype>
#include <cstddef>
#include <cstdarg>
#include <cstdio>
#include <cwchar>
#include <mutex>
#include <sstream>
#include <utility>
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

HANDLE lockDirectory(const std::wstring& path, bool removable = false) {
  const DWORD access = FILE_LIST_DIRECTORY | FILE_ADD_SUBDIRECTORY | FILE_READ_ATTRIBUTES | (removable ? DELETE : 0);
  HANDLE handle = CreateFileW(path.c_str(), access, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                              OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
  if (handle != INVALID_HANDLE_VALUE && (!safeDirectory(handle) || !matchesFinalPath(handle, path))) {
    CloseHandle(handle);
    return INVALID_HANDLE_VALUE;
  }
  return handle;
}

HANDLE openStorageChild(HANDLE parent, const std::wstring& name, bool* created, bool backup = false) {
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
  constexpr ULONG createNew = 2, openIf = 3, directoryFile = 0x00000001, synchronous = 0x00000020, openReparsePoint = 0x00200000;
  // Creation and locking are one operation; backup never takes over a directory it did not create.
  const ACCESS_MASK access = FILE_LIST_DIRECTORY | FILE_ADD_SUBDIRECTORY | FILE_READ_ATTRIBUTES | SYNCHRONIZE |
      (backup ? FILE_ADD_FILE | DELETE : 0);
  const NTSTATUS result = create(&handle, access, &attributes, &status, nullptr, FILE_ATTRIBUTE_DIRECTORY,
      FILE_SHARE_READ | FILE_SHARE_WRITE, backup ? createNew : openIf,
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
struct StorageHandle {
  HANDLE value = INVALID_HANDLE_VALUE;
  explicit StorageHandle(HANDLE handle = INVALID_HANDLE_VALUE) : value(handle) {}
  ~StorageHandle() { reset(); }
  StorageHandle(const StorageHandle&) = delete;
  StorageHandle& operator=(const StorageHandle&) = delete;
  void reset(HANDLE handle = INVALID_HANDLE_VALUE) {
    if (*this) CloseHandle(value);
    value = handle;
  }
  HANDLE release() { return std::exchange(value, INVALID_HANDLE_VALUE); }
  explicit operator bool() const { return value != INVALID_HANDLE_VALUE; }
};

constexpr wchar_t ownerName[] = L".app-storage-owner";
constexpr wchar_t noteName[] = L".backup-in-progress";
constexpr DWORD maxNoteBytes = 16 * 1024 * 1024;

int compareNames(const std::wstring& left, const std::wstring& right) {
  return CompareStringOrdinal(left.c_str(), -1, right.c_str(), -1, TRUE);
}
bool sameName(const std::wstring& left, const std::wstring& right) {
  return compareNames(left, right) == CSTR_EQUAL;
}

std::wstring fullStoragePath(std::wstring path) {
  std::replace(path.begin(), path.end(), L'/', L'\\');
  if (path.starts_with(L"\\\\?\\")) return path;
  if (path.starts_with(L"\\\\")) return L"\\\\?\\UNC\\" + path.substr(2);
  return L"\\\\?\\" + path;
}

bool plainStorageFile(HANDLE handle) {
  BY_HANDLE_FILE_INFORMATION info{};
  return GetFileInformationByHandle(handle, &info) && info.nNumberOfLinks == 1 &&
      !(info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT));
}

bool readStorageFile(HANDLE handle, DWORD maxBytes, std::string* data) {
  LARGE_INTEGER size{};
  DWORD read = 0;
  if (!GetFileSizeEx(handle, &size) || size.QuadPart < 0 || size.QuadPart > maxBytes) return false;
  data->resize(static_cast<size_t>(size.QuadPart));
  return ReadFile(handle, data->data(), static_cast<DWORD>(data->size()), &read, nullptr) && read == data->size();
}

bool flushStorageFile(HANDLE handle, const std::string& data) {
  LARGE_INTEGER start{};
  DWORD written = 0;
  return SetFilePointerEx(handle, start, nullptr, FILE_BEGIN) &&
      WriteFile(handle, data.data(), static_cast<DWORD>(data.size()), &written, nullptr) &&
      written == data.size() && FlushFileBuffers(handle);
}

bool discardStorageArtifact(HANDLE handle) {
  FILE_DISPOSITION_INFO remove{TRUE};
  return SetFileInformationByHandle(handle, FileDispositionInfo, &remove, sizeof(remove));
}

enum class OwnerState { Missing, Partial, Matches, Refused };
OwnerState inspectOwner(HANDLE file, const std::string& expected) {
  if (!plainStorageFile(file)) return OwnerState::Refused;
  std::string actual;
  if (!readStorageFile(file, 512, &actual) || actual.find('\0') != std::string::npos) return OwnerState::Refused;
  if (actual.size() < expected.size() && expected.starts_with(actual)) return OwnerState::Partial;
  if (actual.size() == expected.size() && sameName(widen(actual), widen(expected))) return OwnerState::Matches;
  return OwnerState::Refused;
}

OwnerState openOwner(const std::wstring& path, const std::string& expected, StorageHandle* owner) {
  owner->reset(CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING,
                           FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
  if (!*owner) return GetLastError() == ERROR_FILE_NOT_FOUND ? OwnerState::Missing : OwnerState::Refused;
  return inspectOwner(owner->value, expected);
}

bool completeOwner(const std::wstring& path, const std::string& expected, OwnerState state, StorageHandle* owner) {
  if (state == OwnerState::Matches) return true;
  owner->reset();
  StorageHandle writer(CreateFileW(path.c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr,
      state == OwnerState::Missing ? CREATE_NEW : OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
  if (!writer || inspectOwner(writer.value, expected) != OwnerState::Partial || !flushStorageFile(writer.value, expected)) return false;
  writer.reset();
  return openOwner(path, expected, owner) == OwnerState::Matches;
}

struct StorageEntry {
  std::wstring name;
  DWORD attributes;
};
using StorageEntries = std::vector<StorageEntry>;

bool listStorage(const std::wstring& path, StorageEntries* entries) {
  WIN32_FIND_DATAW entry{};
  HANDLE search = FindFirstFileW((fullStoragePath(path) + L"\\*").c_str(), &entry);
  if (search == INVALID_HANDLE_VALUE) return GetLastError() == ERROR_FILE_NOT_FOUND;
  do {
    std::wstring name = entry.cFileName;
    if (name != L"." && name != L"..") entries->push_back({std::move(name), entry.dwFileAttributes});
  } while (FindNextFileW(search, &entry));
  const DWORD error = GetLastError();
  FindClose(search);
  std::sort(entries->begin(), entries->end(), [](const auto& a, const auto& b) { return compareNames(a.name, b.name) == CSTR_LESS_THAN; });
  return error == ERROR_NO_MORE_FILES && std::adjacent_find(entries->begin(), entries->end(),
      [](const auto& a, const auto& b) { return sameName(a.name, b.name); }) == entries->end();
}

bool safeEntryName(const std::wstring& name) {
  return !name.empty() && name.size() <= 255 && name.back() != L' ' && name.back() != L'.' &&
      name.find_first_of(L"\\/:*?\"<>|") == std::wstring::npos &&
      std::none_of(name.begin(), name.end(), [](wchar_t ch) { return ch < 32; });
}

bool safeBackupEntry(const std::wstring& parent, const StorageEntry& entry) {
  if (!safeEntryName(entry.name) || (entry.attributes & FILE_ATTRIBUTE_REPARSE_POINT)) return false;
  if (!(entry.attributes & FILE_ATTRIBUTE_DIRECTORY)) return true;
  const std::wstring path = parent + L"\\" + entry.name;
  StorageHandle lock(lockDirectory(path));
  StorageEntries children;
  return lock && listStorage(path, &children) && std::all_of(children.begin(), children.end(),
      [&](const auto& child) { return safeBackupEntry(path, child); });
}

bool renameStorageEntry(const std::wstring& source, const std::wstring& target) {
  StorageHandle entry(CreateFileW(fullStoragePath(source).c_str(), DELETE | FILE_READ_ATTRIBUTES,
      FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING,
      FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
  BY_HANDLE_FILE_INFORMATION info{};
  if (!entry || !GetFileInformationByHandle(entry.value, &info) || (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT)) return false;
  const std::wstring destination = fullStoragePath(target);
  const size_t bytes = offsetof(FILE_RENAME_INFO, FileName) + (destination.size() + 1) * sizeof(wchar_t);
  std::vector<unsigned char> data(bytes);
  auto* rename = reinterpret_cast<FILE_RENAME_INFO*>(data.data());
  // Rename the object we checked, without the replace flag or a cross-volume copy fallback.
  rename->ReplaceIfExists = FALSE;
  rename->FileNameLength = static_cast<DWORD>(destination.size() * sizeof(wchar_t));
  std::copy(destination.begin(), destination.end(), rename->FileName);
  return SetFileInformationByHandle(entry.value, FileRenameInfo, rename, static_cast<DWORD>(bytes));
}

struct BackupNote {
  // The first byte changes in place so the original inventory survives a phase transition.
  char phase = 'M';  // Moving, rolling back, finalizing.
  std::wstring folder;
  std::vector<std::wstring> entries;
};

bool datedBackup(const std::wstring& name) {
  if (name.size() != 22 || !name.starts_with(L"backup-") || name[15] != L'-') return false;
  for (size_t i = 7; i < name.size(); ++i)
    if (i != 15 && (name[i] < L'0' || name[i] > L'9')) return false;
  return true;
}

bool readBackupNote(HANDLE file, BackupNote* note) {
  std::string data;
  if (!plainStorageFile(file) || !readStorageFile(file, maxNoteBytes, &data) || data.size() < 3 ||
      data[1] != '\n' || data.back() != '\n') return false;
  note->phase = data[0];
  if (note->phase != 'M' && note->phase != 'R' && note->phase != 'F') return false;
  std::istringstream lines(data.substr(2));
  std::string line;
  if (!std::getline(lines, line)) return false;
  note->folder = widen(line);
  if (!datedBackup(note->folder)) return false;
  while (std::getline(lines, line)) {
    auto entry = widen(line);
    if (!safeEntryName(entry) || narrow(entry) != line || sameName(entry, noteName) || sameName(entry, note->folder) ||
        (!note->entries.empty() && compareNames(note->entries.back(), entry) != CSTR_LESS_THAN)) return false;
    note->entries.push_back(std::move(entry));
  }
  return !note->entries.empty();
}

bool newBackup(const std::wstring& root, HANDLE directory, const StorageEntries& existing, BackupNote* note,
               StorageHandle* backup, StorageHandle* file, std::string* error) {
  FILETIME now{};
  GetSystemTimeAsFileTime(&now);
  ULARGE_INTEGER tick{};
  tick.LowPart = now.dwLowDateTime;
  tick.HighPart = now.dwHighDateTime;
  // Choose an unused timestamp without waiting for the clock or replacing earlier backups.
  for (size_t attempt = 0; attempt <= existing.size(); ++attempt, tick.QuadPart += 10000000ULL) {
    FILETIME time{tick.LowPart, tick.HighPart};
    SYSTEMTIME date{};
    if (!FileTimeToSystemTime(&time, &date)) break;
    wchar_t candidate[23]{};
    if (swprintf_s(candidate, L"backup-%04u%02u%02u-%02u%02u%02u", static_cast<unsigned>(date.wYear),
        static_cast<unsigned>(date.wMonth), static_cast<unsigned>(date.wDay), static_cast<unsigned>(date.wHour),
        static_cast<unsigned>(date.wMinute), static_cast<unsigned>(date.wSecond)) != 22) break;
    if (std::any_of(existing.begin(), existing.end(), [&](const auto& entry) { return sameName(entry.name, candidate); })) continue;
    note->folder = candidate;
    bool created = false;
    backup->reset(openStorageChild(directory, note->folder, &created, true));
    break;
  }
  if (!*backup) { *error = "Could not create a dated app data backup."; return false; }
  std::string data = "M\n" + narrow(note->folder) + "\n";
  for (const auto& entry : existing) {
    const auto name = narrow(entry.name);
    if (widen(name) != entry.name || data.size() + name.size() + 1 > maxNoteBytes) break;
    note->entries.push_back(entry.name);
    data += name + "\n";
  }
  if (note->entries.size() == existing.size()) {
    file->reset(CreateFileW((root + L"\\" + noteName).c_str(), GENERIC_WRITE | DELETE, 0, nullptr, CREATE_NEW,
                             FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
    if (*file && flushStorageFile(file->value, data)) return true;
  }
  if (!*file || discardStorageArtifact(file->value)) discardStorageArtifact(backup->value);
  *error = "Could not record the app data backup. No app files were moved.";
  return false;
}

bool noteContains(const BackupNote& note, const std::wstring& name) {
  const auto i = std::lower_bound(note.entries.begin(), note.entries.end(), name,
      [](const auto& a, const auto& b) { return compareNames(a, b) == CSTR_LESS_THAN; });
  return i != note.entries.end() && sameName(*i, name);
}

bool backupPositions(const std::wstring& root, const std::wstring& backup, const BackupNote& note,
                     OwnerState state, std::vector<bool>* moved) {
  StorageEntries source, saved;
  if (!listStorage(backup, &saved)) return false;
  if (note.phase != 'F' || state != OwnerState::Matches) {
    if (!listStorage(root, &source)) return false;
    std::erase_if(source, [&](const auto& entry) { return sameName(entry.name, note.folder) || sameName(entry.name, noteName) ||
        (note.phase == 'F' && state == OwnerState::Partial && sameName(entry.name, ownerName)); });
  }
  const auto safeEntries = [&](const std::wstring& parent, const StorageEntries& entries) {
    return std::all_of(entries.begin(), entries.end(), [&](const auto& entry) {
      return noteContains(note, entry.name) && safeBackupEntry(parent, entry);
    });
  };
  if (!safeEntries(root, source) || !safeEntries(backup, saved)) return false;
  if (note.phase == 'F' && (!source.empty() || saved.size() != note.entries.size())) return false;
  size_t from = 0, into = 0;
  for (const auto& name : note.entries) {
    const bool atSource = from < source.size() && sameName(source[from].name, name);
    const bool atBackup = into < saved.size() && sameName(saved[into].name, name);
    if (atSource == atBackup) return false;
    from += atSource;
    into += atBackup;
    moved->push_back(atBackup);
  }
  return true;
}

bool restoreBackup(const std::wstring& root, const std::wstring& backup, const BackupNote& note,
                   const std::vector<bool>& moved, StorageHandle* file, StorageHandle* folder) {
  bool restored = true;
  for (size_t i = note.entries.size(); i-- > 0;) {
    if (!moved[i]) continue;
    const auto name = L"\\" + note.entries[i];
    if (!renameStorageEntry(backup + name, root + name)) restored = false;
  }
  if (!restored || !discardStorageArtifact(file->value)) return false;
  file->reset();
  const bool removed = discardStorageArtifact(folder->value);
  folder->reset();
  return removed;
}

bool preparePackageStorage(const std::wstring& root, HANDLE directory, const std::string& expected,
                           OwnerState state, StorageHandle* owner, std::string* error) {
  const std::wstring marker = root + L"\\" + ownerName;
  const std::wstring journal = root + L"\\" + noteName;
  StorageHandle file, folder;
  BackupNote note;
  for (;;) {
    file.reset(CreateFileW(journal.c_str(), GENERIC_READ | GENERIC_WRITE | DELETE, 0, nullptr, OPEN_EXISTING,
                           FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
    if (!file) {
      if (GetLastError() != ERROR_FILE_NOT_FOUND) { *error = "Could not open the app data backup record."; return false; }
      if (state == OwnerState::Matches) return true;
      StorageEntries existing;
      if (!listStorage(root, &existing) || !std::all_of(existing.begin(), existing.end(),
          [&](const auto& entry) { return safeBackupEntry(root, entry); })) {
        *error = "The app data folder contains a link or an unreadable entry.";
        return false;
      }
      if (existing.empty()) return completeOwner(marker, expected, state, owner);
      if (!newBackup(root, directory, existing, &note, &folder, &file, error)) return false;
    } else {
      if (!readBackupNote(file.value, &note) || (state == OwnerState::Matches && note.phase != 'F')) {
        *error = "The app data backup record is invalid. The app did not start.";
        return false;
      }
      folder.reset(lockDirectory(root + L"\\" + note.folder, true));
    }
    const std::wstring backup = root + L"\\" + note.folder;
    std::vector<bool> moved;
    if (!folder || !backupPositions(root, backup, note, state, &moved)) {
      *error = "The app data backup is missing, unsafe or conflicts with existing files.";
      return false;
    }
    if (note.phase != 'F') owner->reset();  // A partial owner is itself one of the files to move.
    if (note.phase == 'R') {
      if (!restoreBackup(root, backup, note, moved, &file, &folder)) {
        *error = "Could not restore the app data backup. Close programs using those files and try again.";
        return false;
      }
      note = {};
      state = openOwner(marker, expected, owner);
      if (state == OwnerState::Refused || state == OwnerState::Matches) return false;
      continue;
    }
    if (note.phase == 'M') {
      for (size_t i = 0; i < moved.size(); ++i) {
        if (moved[i]) continue;
        const auto name = L"\\" + note.entries[i];
        if (!renameStorageEntry(root + name, backup + name)) {
          const bool recorded = flushStorageFile(file.value, "R");
          const bool restored = restoreBackup(root, backup, note, moved, &file, &folder);
          *error = "Could not back up " + narrow(note.entries[i]) + ". Close programs using the app data and try again.";
          if (!restored) *error += recorded ? " Some files still need to be restored." : " The recovery status could not be saved.";
          return false;
        }
        moved[i] = true;
      }
      if (!flushStorageFile(file.value, "F")) {
        *error = "Could not save the completed app data move. The app did not start.";
        return false;
      }
      state = OwnerState::Missing;
    }
    if (!completeOwner(marker, expected, state, owner)) return false;
    if (!discardStorageArtifact(file.value)) {
      *error = "Could not clear the completed app data backup record.";
      return false;
    }
    return true;
  }
}
}  // namespace

bool ownedStorageDir(const std::wstring& base, const std::wstring& group, const std::wstring& id,
                     std::wstring* result, std::string* error, bool package) {
  result->clear();
  error->clear();
  const auto fail = [&](const char* reason) {
    if (error->empty()) *error = reason;
    return false;
  };
  if (!validDataFolder(narrow(group)) || !validDataFolder(narrow(id))) return fail("Invalid app data identity.");
  StorageHandle root(lockDirectory(base));
  if (!root) return fail("The app data root is inaccessible or unsafe.");
  bool created = false;
  StorageHandle parent(openStorageChild(root.value, group, &created));
  if (!parent) return fail("The app data group is inaccessible or unsafe.");
  StorageHandle directory(openStorageChild(parent.value, id, &created));
  if (!directory) return fail("The app data folder is inaccessible or unsafe.");
  const std::wstring leaf = base + L"\\" + group + L"\\" + id;
  const std::wstring marker = leaf + L"\\" + ownerName;
  const std::string expected = "app-storage-v1\n" + narrow(group) + "\n" + narrow(id) + "\n";
  StorageHandle owner;
  const OwnerState state = openOwner(marker, expected, &owner);
  if (state == OwnerState::Refused) return fail("The app data folder has an invalid or foreign ownership marker.");
  if (package) {
    if (!preparePackageStorage(leaf, directory.value, expected, state, &owner, error))
      return fail("Could not finish preparing the app data folder.");
  } else if (state != OwnerState::Matches) {
    StorageEntries entries;
    if (!listStorage(leaf, &entries) || std::any_of(entries.begin(), entries.end(),
        [&](const auto& entry) { return !sameName(entry.name, ownerName); }))
      return fail("The app data folder is not owned by the standalone host.");
    if (!completeOwner(marker, expected, state, &owner)) return fail("Could not write the app data ownership marker.");
  }
  // Hold the checked directories and marker without delete sharing for the lifetime of the host.
  for (auto* handle : {&root, &parent, &directory, &owner}) g_storageLocks.push_back(handle->release());
  *result = leaf;
  return true;
}

bool knownStorageDir(bool low, const std::wstring& group, const std::wstring& id,
                     std::wstring* result, std::string* error, bool package) {
  PWSTR base = nullptr;
  const HRESULT status = SHGetKnownFolderPath(low ? FOLDERID_LocalAppDataLow : FOLDERID_LocalAppData, 0, nullptr, &base);
  if (FAILED(status) || !base) {
    CoTaskMemFree(base);
    *error = "Windows app data folder is unavailable";
    return false;
  }
  const std::wstring root(base);
  CoTaskMemFree(base);
  return ownedStorageDir(root, group, id, result, error, package);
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
