#include "prerequisite_runtime.h"
#include <userenv.h>
#include <aclapi.h>
#include <sddl.h>
#include <thread>
#include <mutex>
#include <set>
#include <algorithm>
namespace prerequisite {
namespace fs = std::filesystem;
namespace {
struct Local {
  void* p = nullptr;
  ~Local() {
    if (p) LocalFree(p);
  }
};
struct Sid {
  PSID p = nullptr;
  ~Sid() {
    if (p) FreeSid(p);
  }
};
std::string encode(const Bytes& b) {
  std::string s;
  s.reserve(b.size() * 2);
  for (auto v : b) {
    s += "0123456789abcdef"[v >> 4];
    s += "0123456789abcdef"[v & 15];
  }
  return s;
}
Bytes decode(const Json& j) {
  if (!j.is_string()) throw Error("format");
  auto s = j.get<std::string>();
  if (s.size() > 8192 || s.size() % 2) throw Error("limit");
  Bytes b;
  for (size_t i = 0; i < s.size(); i += 2) {
    auto a = std::string("0123456789abcdef").find(s[i]), c = std::string("0123456789abcdef").find(s[i + 1]);
    if (a == std::string::npos || c == std::string::npos) throw Error("format");
    b.push_back(static_cast<unsigned char>((a << 4) | c));
  }
  return b;
}
std::wstring quote(const std::wstring& s) {
  std::wstring out = L"\"";
  size_t slashes = 0;
  for (auto c : s) {
    if (c == L'\\') {
      ++slashes;
      continue;
    }
    if (c == L'\"')
      out.append(slashes * 2 + 1, L'\\');
    else
      out.append(slashes, L'\\');
    slashes = 0;
    out += c;
  }
  out.append(slashes * 2, L'\\');
  return out + L"\"";
}
void acl(const fs::path& path, PSID sid) {
  // Protected DACL: the runtime user (including a later non-elevated app) and
  // system retain control; the sandbox's restricted SID gets read/execute only.
  LPWSTR sidText = nullptr;
  if (!ConvertSidToStringSidW(sid, &sidText)) throw Error("permission");
  Local text{sidText};
  std::wstring sddl = L"D:P(A;OICI;FA;;;" + wide(userSid()) + L")(A;OICI;FA;;;SY)(A;OICI;GRGX;;;" +
                      std::wstring(sidText) + L")";
  PSECURITY_DESCRIPTOR sd = nullptr;
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.c_str(), SDDL_REVISION_1, &sd, nullptr))
    throw Error("permission");
  Local descriptor{sd};
  BOOL present, def;
  PACL dacl;
  if (!GetSecurityDescriptorDacl(sd, &present, &dacl, &def) ||
      SetNamedSecurityInfoW(const_cast<LPWSTR>(path.c_str()), SE_FILE_OBJECT,
                            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION, nullptr, nullptr,
                            dacl, nullptr))
    throw Error("permission");
}
void transfer(HANDLE h, void* data, DWORD n, bool writing) {
  auto p = static_cast<unsigned char*>(data);
  while (n) {
    DWORD got = 0;
    bool ok = writing ? WriteFile(h, p, n, &got, nullptr) : ReadFile(h, p, n, &got, nullptr);
    if (!ok || !got) throw Error("interrupted");
    p += got;
    n -= got;
  }
}
void send(HANDLE h, const Json& j) {
  auto s = j.dump();
  if (s.size() > 1048576) throw Error("limit");
  DWORD n = DWORD(s.size());
  transfer(h, &n, 4, true);
  transfer(h, s.data(), n, true);
}
Json receive(HANDLE h) {
  DWORD n = 0;
  transfer(h, &n, 4, false);
  if (n < 2 || n > 1048576) throw Error("limit");
  std::string s(n, 0);
  transfer(h, s.data(), n, false);
  return Json::parse(s);
}
bool emptyJob(HANDLE job) {
  JOBOBJECT_BASIC_ACCOUNTING_INFORMATION i{};
  return QueryInformationJobObject(job, JobObjectBasicAccountingInformation, &i, sizeof(i), nullptr) &&
         !i.ActiveProcesses;
}
}  // namespace
Result run(const Operation& op, const std::atomic<bool>& cancel,
           const std::function<void(const Json&)>& progress) {
  auto d = declaration(op.declaration);
  auto limits = d.at("limits");
  if (op.input.size() > limits.at("archiveBytes").get<uint64_t>()) throw Error("limit");
  auto launch = d.at(op.install ? "install" : "check");
  auto opId = randomId(), snapshot = randomId();
  Json grants = Json::array();
  std::map<std::string, std::string> tokens;
  for (auto kind : {"user-store", "input-file", "scratch"}) {
    if (!op.install && std::string(kind) != "user-store") continue;
    tokens[kind] = randomId();
    grants.push_back({{"kind", kind},
                      {"token", tokens[kind]},
                      {"access", std::string(kind) == "scratch" ? "candidate" : "read"}});
  }
  Json request{{"version", 1},
               {"id", opId},
               {"operation", op.install ? "install" : "check"},
               {"capabilities", grants}};
  if (!op.install) request["snapshot"] = snapshot;
  // Read every file from checked installed bytes before giving the sandbox a separate
  // immutable read/execute capsule. No ACL mutations of the installation are needed.
  if (!op.packageInventory.is_array() || op.packageInventory.empty() || op.packageInventory.size() > runtimeFileLimit)
    throw Error("integrity");
  Files runtime;
  uint64_t runtimeBytes = 0;
  std::set<std::string> folded;
  for (const auto& item : op.packageInventory) {
    keys(item, {"file", "sha256"}, {"file", "sha256"});
    auto name = item.at("file").get<std::string>();
    if (!safePath(name)) throw Error("integrity");
    auto lower = name;
    std::transform(lower.begin(), lower.end(), lower.begin(),
                   [](unsigned char c) { return char(tolower(c)); });
    if (!folded.insert(lower).second) throw Error("integrity");
    auto b = readFile(op.packageRoot / wide(name), limits.at("scratchBytes").get<uint64_t>() - runtimeBytes);
    runtimeBytes += b.size();
    if (hash(b) != item.at("sha256").get<std::string>()) throw Error("integrity");
    runtime.emplace(name, std::move(b));
  }
  if (!runtime.count(launch.at("program"))) throw Error("integrity");
  auto capsule = fs::absolute(op.scratch / L"tools").make_preferred();
  if (fs::exists(op.scratch)) throw Error("integrity");
  fs::create_directory(op.scratch);
  struct Cleanup {
    fs::path p;
    bool keep = false;
    ~Cleanup() {
      if (!keep) {
        std::error_code e;
        fs::remove_all(p, e);
      }
    }
  } cleanup{op.scratch};
  fs::create_directory(capsule);
  for (auto& [name, b] : runtime) {
    auto p = capsule / wide(name);
    fs::create_directories(p.parent_path());
    writeFile(p, b);
  }
  Sid sid;
  const auto containerName = wide("LocalOperation" + randomId().substr(0, 32));
  const auto profileText = utf8(containerName);
  writeFile(op.scratch / L"sandbox-profile", Bytes(profileText.begin(), profileText.end()));
  if (FAILED(CreateAppContainerProfile(containerName.c_str(), L"Local operation", L"Local operation", nullptr,
                                       0, &sid.p)))
    throw Error("permission");
  struct ProfileCleanup {
    std::wstring name;
    Cleanup& scratch;
    ~ProfileCleanup() {
      HRESULT status = E_FAIL;
      for (int i = 0; i < 3; ++i) {
        status = DeleteAppContainerProfile(name.c_str());
        if (SUCCEEDED(status) || status == HRESULT_FROM_WIN32(ERROR_NOT_FOUND) ||
            status == HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND) ||
            status == HRESULT_FROM_WIN32(ERROR_PATH_NOT_FOUND))
          return;
        Sleep(25);
      }
      scratch.keep = true;
    }
  } profileCleanup{containerName, cleanup};
  LPWSTR sidName = nullptr, folder = nullptr;
  if (!ConvertSidToStringSidW(sid.p, &sidName)) throw Error("permission");
  Local sidNameOwner{sidName};
  if (FAILED(GetAppContainerFolderPath(sidName, &folder))) throw Error("permission");
  struct FolderName {
    LPWSTR p;
    ~FolderName() { CoTaskMemFree(p); }
  } folderOwner{folder};
  // The profile is required for Windows process creation, but is never a temp grant.
  acl(fs::path(folder), sid.p);
  size_t profileEntries = 0;
  for (const auto& entry : fs::recursive_directory_iterator(folder)) {
    const auto attributes = GetFileAttributesW(entry.path().c_str());
    if (++profileEntries > 4096 || attributes == INVALID_FILE_ATTRIBUTES ||
        attributes & FILE_ATTRIBUTE_REPARSE_POINT)
      throw Error("permission");
    acl(entry.path(), sid.p);  // remove explicit writable grants, not only inherited ones
  }
  acl(capsule, sid.p);
  for (const auto& entry : fs::recursive_directory_iterator(capsule)) acl(entry.path(), sid.p);
  std::wstring command = quote((capsule / wide(launch.at("program"))).wstring());
  for (const auto& arg : launch.at("args")) {
    if (arg.is_string()) {
      command += L" " + quote(wide(arg));
      continue;
    }
    if (arg.contains("capability")) {
      if (arg.contains("flag")) command += L" " + quote(wide(arg.at("flag")));
      command += L" " + quote(wide(tokens.at(arg.at("capability"))));
    } else {
      auto relative = arg.at(arg.contains("file") ? "file" : "directory").get<std::string>();
      const auto cwdName = launch.at("cwd").get<std::string>();
      auto name = cwdName == "." ? relative : relative == "." ? cwdName : cwdName + "/" + relative;
      if (arg.contains("file") && !runtime.count(name)) throw Error("integrity");
      auto p = capsule / wide(name);
      if (!fs::exists(p) || arg.contains("directory") && !fs::is_directory(p)) throw Error("integrity");
      command +=
          L" " + quote(arg.contains("flag") ? wide(arg.at("flag")) + L"=" + wide(relative) : wide(relative));
    }
  }
  auto cwd = capsule / wide(launch.at("cwd"));
  if (!fs::is_directory(cwd)) throw Error("integrity");
  SECURITY_ATTRIBUTES sa{sizeof(sa), nullptr, TRUE};
  HANDLE a, b;
  if (!CreatePipe(&a, &b, &sa, 16384)) throw Error("permission");
  Handle parentRead(a), childWrite(b);
  if (!CreatePipe(&a, &b, &sa, 16384)) throw Error("permission");
  Handle childRead(a), parentWrite(b);
  SetHandleInformation(parentRead.value, HANDLE_FLAG_INHERIT, 0);
  SetHandleInformation(parentWrite.value, HANDLE_FLAG_INHERIT, 0);
  Handle job(CreateJobObjectW(nullptr, nullptr));
  if (!job) throw Error("permission");
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION lim{};
  lim.BasicLimitInformation.LimitFlags =
      JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_JOB_MEMORY | JOB_OBJECT_LIMIT_ACTIVE_PROCESS;
  lim.JobMemoryLimit = SIZE_T(limits.at("memoryBytes").get<uint64_t>());
  lim.BasicLimitInformation.ActiveProcessLimit = 1;
  if (!SetInformationJobObject(job.value, JobObjectExtendedLimitInformation, &lim, sizeof(lim)))
    throw Error("permission");
  SIZE_T n = 0;
  InitializeProcThreadAttributeList(nullptr, 4, 0, &n);
  std::vector<unsigned char> buffer(n);
  auto attrs = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(buffer.data());
  if (!InitializeProcThreadAttributeList(attrs, 4, 0, &n)) throw Error("permission");
  struct Attributes {
    LPPROC_THREAD_ATTRIBUTE_LIST p;
    ~Attributes() { DeleteProcThreadAttributeList(p); }
  } attributes{attrs};
  SECURITY_CAPABILITIES caps{};
  caps.AppContainerSid = sid.p;
  HANDLE handles[]{childRead.value, childWrite.value};
  DWORD64 mitigations = PROCESS_CREATION_MITIGATION_POLICY_WIN32K_SYSTEM_CALL_DISABLE_ALWAYS_ON;
  if (!UpdateProcThreadAttribute(attrs, 0, PROC_THREAD_ATTRIBUTE_MITIGATION_POLICY, &mitigations,
                                 sizeof(mitigations), nullptr, nullptr))
    throw Error("permission");
  DWORD packagesPolicy = PROCESS_CREATION_ALL_APPLICATION_PACKAGES_OPT_OUT;
  if (!UpdateProcThreadAttribute(attrs, 0, PROC_THREAD_ATTRIBUTE_ALL_APPLICATION_PACKAGES_POLICY,
                                 &packagesPolicy, sizeof(packagesPolicy), nullptr, nullptr))
    throw Error("permission");
  if (!UpdateProcThreadAttribute(attrs, 0, PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES, &caps, sizeof(caps),
                                 nullptr, nullptr) ||
      !UpdateProcThreadAttribute(attrs, 0, PROC_THREAD_ATTRIBUTE_HANDLE_LIST, handles, sizeof(handles),
                                 nullptr, nullptr))
    throw Error("permission");
  STARTUPINFOEXW si{};
  si.StartupInfo.cb = sizeof(si);
  si.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
  si.StartupInfo.hStdInput = childRead.value;
  si.StartupInfo.hStdOutput = childWrite.value;
  si.StartupInfo.hStdError = childWrite.value;
  si.lpAttributeList = attrs;
  wchar_t system[MAX_PATH];
  if (!GetSystemWindowsDirectoryW(system, MAX_PATH)) throw Error("permission");
  std::wstring environment;
  for (const auto& item : std::vector<std::wstring>{
           L"SystemRoot=" + std::wstring(system), L"WINDIR=" + std::wstring(system),
           L"PATH=" + std::wstring(system) + L"\\System32", L"USERPROFILE=" + std::wstring(folder),
           L"LOCALAPPDATA=" + std::wstring(folder), L"APPDATA=" + std::wstring(folder),
           L"TEMP=" + std::wstring(folder), L"TMP=" + std::wstring(folder)}) {
    environment += item;
    environment.push_back(0);
  }
  environment.push_back(0);
  PROCESS_INFORMATION pi{};
  if (!CreateProcessW(
          (capsule / wide(launch.at("program"))).c_str(), command.data(), nullptr, nullptr, TRUE,
          EXTENDED_STARTUPINFO_PRESENT | CREATE_SUSPENDED | CREATE_NO_WINDOW | CREATE_UNICODE_ENVIRONMENT,
          environment.data(), cwd.c_str(), &si.StartupInfo, &pi)) {
#ifdef PREREQUISITE_TESTING
    fprintf(stderr, "sandbox launch error %lu\n", GetLastError());
#endif
    throw Error("permission");
  }
  Handle process(pi.hProcess), thread(pi.hThread);
  if (!AssignProcessToJobObject(job.value, process.value)) {
    TerminateProcess(process.value, 1);
    WaitForSingleObject(process.value, 2000);
    throw Error("permission");
  }
  childRead.reset();
  childWrite.reset();
  std::timed_mutex writes;
  auto transmit = [&](const Json& value) {
    std::lock_guard lock(writes);
    send(parentWrite.value, value);
  };
  auto started = GetTickCount64();
  auto timeout = limits.at(op.install ? "installMs" : "checkMs").get<uint64_t>();
  std::atomic<bool> done = false, expired = false;
  // Watchdog also breaks a malicious worker that stops reading a bounded broker reply.
  std::thread watchdog([&] {
    while (!done) {
      if (cancel || GetTickCount64() - started >= timeout) {
        expired = true;
        std::thread notification;
        if (cancel)
          notification = std::thread([&] {
            try {
              if (writes.try_lock_for(std::chrono::milliseconds(5))) {
                std::unique_lock<std::timed_mutex> lock(writes, std::adopt_lock);
                send(parentWrite.value, {{"version", 1}, {"id", opId}, {"type", "cancel"}});
              }
            } catch (...) {
            }
          });
        if (notification.joinable()) Sleep(25);  // a finite cooperative drain, never a renewed deadline
        TerminateJobObject(job.value, 2);
        if (notification.joinable()) {
          CancelSynchronousIo(notification.native_handle());
          notification.join();
        }
        break;
      }
      Sleep(5);
    }
  });
  struct Stop {
    HANDLE job;
    std::atomic<bool>& done;
    std::thread& t;
    ~Stop() {
      done = true;
      if (t.joinable()) t.join();
      TerminateJobObject(job, 0);
      for (int i = 0; i < 200 && !emptyJob(job); ++i) Sleep(5);
    }
  } stop{job.value, done, watchdog};
  if (ResumeThread(thread.value) == DWORD(-1)) throw Error("internal");
  transmit(request);
  Result result;
  uint64_t total = 0, writeBytes = 0, readBytes = 0;
  bool terminal = false;
  const uint64_t scratchMax = std::min(limits.at("scratchBytes").get<uint64_t>() - runtimeBytes,
                                       limits.at("storeBytes").get<uint64_t>());
  while (true) {
    if (expired) throw Error(cancel ? "interrupted" : "limit");
    DWORD available = 0;
    bool pipe = PeekNamedPipe(parentRead.value, nullptr, 0, nullptr, &available, nullptr);
    if (!available) {
      if (WaitForSingleObject(process.value, 0) == WAIT_OBJECT_0 || !pipe) break;
      Sleep(2);
      continue;
    }
    auto j = receive(parentRead.value);
    auto type = j.value("type", "");
    if (terminal) throw Error("format");
    if (type == "broker") {
      keys(j, {"version", "id", "type", "token", "action", "file", "offset", "bytes", "data"},
           {"version", "id", "type", "token", "action"});
      if (j.dump().size() > 16384 || j.at("version") != 1 || j.at("id") != opId) throw Error("format");
      auto token = j.at("token").get<std::string>(), action = j.at("action").get<std::string>();
      Json reply{{"version", 1}, {"id", opId}, {"type", "broker-result"}};
      if (action == "list" && token == tokens.at("user-store")) {
        keys(j, {"version", "id", "type", "token", "action"});
        reply["files"] = inventory(op.store);
      } else if (action == "stat" && op.install && token == tokens.at("input-file")) {
        keys(j, {"version", "id", "type", "token", "action"});
        reply["bytes"] = op.input.size();
      } else if (action == "read" &&
                 (token == tokens.at("user-store") || op.install && token == tokens.at("input-file"))) {
        keys(j, {"version", "id", "type", "token", "action", "file", "offset", "bytes"}, {"offset", "bytes"});
        const Bytes* bytes = &op.input;
        if (token == tokens.at("user-store")) {
          auto it = op.store.find(j.at("file").get<std::string>());
          if (it == op.store.end()) throw Error("integrity");
          bytes = &it->second;
        } else if (j.contains("file"))
          throw Error("format");
        if (!j.at("offset").is_number_unsigned() && !j.at("offset").is_number_integer() ||
            !j.at("bytes").is_number_integer())
          throw Error("format");
        auto offset = j.at("offset").get<uint64_t>(), count = j.at("bytes").get<uint64_t>();
        if (count > 4096 || offset > bytes->size() || count > bytes->size() - offset ||
            readBytes > uint64_t(2) * (limits.at("archiveBytes").get<uint64_t>() +
                                       limits.at("storeBytes").get<uint64_t>()) -
                            count)
          throw Error("limit");
        readBytes += count;
        reply["data"] =
            encode(Bytes(bytes->begin() + size_t(offset), bytes->begin() + size_t(offset + count)));
      } else if (action == "append" && op.install && token == tokens.at("scratch")) {
        keys(j, {"version", "id", "type", "token", "action", "file", "data"}, {"file", "data"});
        auto name = j.at("file").get<std::string>();
        if (!safePath(name)) throw Error("integrity");
        auto bytes = decode(j.at("data"));
        if (bytes.size() > scratchMax - writeBytes ||
            result.candidate.size() >= 4096 && !result.candidate.count(name))
          throw Error("limit");
        for (auto& [other, otherBytes] : result.candidate) {
          auto left = wide(other), right = wide(name);
          std::transform(left.begin(), left.end(), left.begin(), towlower);
          std::transform(right.begin(), right.end(), right.begin(), towlower);
          if (left == right && other != name || left.rfind(right + L"/", 0) == 0 ||
              right.rfind(left + L"/", 0) == 0)
            throw Error("integrity");
        }
        writeBytes += bytes.size();
        auto& out = result.candidate[name];
        out.insert(out.end(), bytes.begin(), bytes.end());
        reply["bytes"] = bytes.size();
      } else
        throw Error("format");
      transmit(reply);
      continue;
    }
    total += j.dump().size();
    if (total > 1048576 || j.at("version") != 1 || j.at("id") != opId) throw Error("format");
    if (type == "progress") {
      keys(j, {"version", "id", "type", "step", "percent"}, {"step"});
      auto step = j.at("step");
      if (j.dump().size() > 8192 || (step != "checking" && step != "converting" && step != "validating") ||
          j.contains("percent") && (!j.at("percent").is_number_integer() || j.at("percent").get<int>() < 0 ||
                                    j.at("percent").get<int>() > 100))
        throw Error("format");
      if (progress) progress(j);
    } else if (type == "result") {
      auto state = j.value("state", "");
      if (state == "available" && !op.install) {
        verifyEvidence(j, d, snapshot, op.store);
      } else {
        keys(j, {"version", "id", "type", "state", "code"}, {"state"});
        if (j.dump().size() > 8192 ||
            (state != "failed" && state != "cancelled" &&
             (op.install ? state != "candidate"
                         : state != "missing" && state != "invalid" && state != "incompatible")))
          throw Error("format");
        if (j.contains("code")) {
          auto code = j.at("code").get<std::string>();
          if (code != "permission" && code != "format" && code != "integrity" && code != "compatibility" &&
              code != "limit" && code != "interrupted" && code != "internal")
            throw Error("format");
        }
      }
      terminal = true;
      result.terminal = j;
    } else
      throw Error("format");
  }
  DWORD exit = 1;
  GetExitCodeProcess(process.value, &exit);
  if (expired || cancel) throw Error(cancel ? "interrupted" : "limit");
  if (!terminal || exit != 0) {
#ifdef PREREQUISITE_TESTING
    fprintf(stderr, "operation did not complete: child exit %lu\n", exit);
#endif
    throw Error("interrupted");
  }
  return result;
}
}  // namespace prerequisite
