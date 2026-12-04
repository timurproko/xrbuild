#pragma once
#include "prerequisite_runtime.h"
#include <shlobj.h>
#include <algorithm>
#include <cwctype>
namespace prerequisite::picker {
// Input is the already validated declaration's accepted extensions.
inline std::wstring filter(const Json& accepted) {
  std::wstring pattern, types;
  bool archives = true;
  for (const auto& value : accepted) {
    auto extension = value.get<std::string>();
    if (!pattern.empty()) { pattern += L";"; types += L", "; }
    pattern += L"*" + wide(extension);
    auto type = wide(extension.substr(1));
    std::transform(type.begin(), type.end(), type.begin(), towupper);
    types += type;
    archives = archives && (extension == ".zip" || extension == ".7z" || extension == ".rar" ||
                            extension == ".tar" || extension == ".tgz" || extension == ".gz" ||
                            extension == ".bz2" || extension == ".xz");
  }
  auto text = types + (archives ? accepted.size() == 1 ? L" archive (" : L" archives ("
                               : accepted.size() == 1 ? L" file (" : L" files (") + pattern + L")";
  text.push_back(0); text += pattern; text.push_back(0); text.push_back(0);
  return text;  // One matching-files entry only; never an unrestricted fallback.
}
inline std::filesystem::path knownFolder(bool downloads) {
  PWSTR value = nullptr;
  auto status = SHGetKnownFolderPath(downloads ? FOLDERID_Downloads : FOLDERID_Documents,
                                     KF_FLAG_DONT_VERIFY, nullptr, &value);
  std::filesystem::path path;
  if (SUCCEEDED(status) && value) path = value;
  if (value) CoTaskMemFree(value);
  return path;
}
inline std::filesystem::path folder(const std::function<std::filesystem::path(bool)>& resolve = {}) {
  for (bool downloads : {true, false}) {
    auto path = resolve ? resolve(downloads) : knownFolder(downloads);
    if (path.empty() || !path.is_absolute()) continue;
    Handle directory(CreateFileW(path.c_str(), FILE_LIST_DIRECTORY | FILE_READ_ATTRIBUTES,
                                  FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr,
                                  OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, nullptr));
    BY_HANDLE_FILE_INFORMATION info{};
    if (directory && GetFileInformationByHandle(directory.value, &info) &&
        info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) return path;
  }
  throw Error("permission");  // No implicit current/install/scratch-directory fallback.
}
}  // namespace prerequisite::picker
