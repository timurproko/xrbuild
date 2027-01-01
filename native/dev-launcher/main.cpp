// Dev launcher: starts one command inside its own Job Object before the command runs its first instruction. A run that
// ends in success exits only once that job is empty; every other ending says on the final stderr line what it could not
// confirm.
//
//   xrb-dev-launcher --version
//   xrb-dev-launcher [--control-pipe <name>] -- <command line>
//
// The owner's own command line must name this executable quoted when its path has spaces (Node: argv0 set to the quoted
// path, with windowsVerbatimArguments), as the first word is read the way the C runtime reads it.
// Command line: everything after the first standalone "--" reaches CreateProcessW byte for byte as the child's command
// line (never re-quoted), so a cmd.exe wrapper keeps its quoting and %VAR% expansion. The child inherits this process's
// environment and working directory unchanged.
// Streams: stdin is NUL. stdout and stderr are the launcher's own handles, inherited, so nothing is buffered or re-encoded.
// A launcher whose stdout or stderr is a console keeps that console for the child; redirected streams (the panel's pipes)
// start the child with no window.
// Node IPC: libuv describes extra stdio (the IPC pipe, with NODE_CHANNEL_FD in the environment) in STARTUPINFO's
// lpReserved2. It is passed on with every handle it names, so the child's channel is the owner's channel.
// Containment: KILL_ON_JOB_CLOSE, no breakaway. The child is created suspended and already in the job (job list
// attribute, which also nests inside a job this process is in), checked, then resumed. If any step fails, nothing runs.
// Stop: --control-pipe <name> makes the launcher own \\.\pipe\<name> (first instance, local clients only, and only
// this logon session through an explicit DACL). Once the child runs it accepts one client and writes "ready\n". Any byte,
// or the client closing the pipe, is a Stop request: the job is terminated. A pipe that cannot be served is not a Stop:
// the job is still terminated, but the report says the control failed. Killing the launcher itself also kills the tree
// (job closes) but no report can follow.
// Exit: after the root exits on its own or on Stop, leftovers are terminated and the launcher waits for zero active
// processes. The final stderr line is the authoritative result:
//   [launcher] job empty, root exit <code>[, stopped]
//   [launcher] job not empty: <n> processes
//   [launcher] control pipe failed (error <n>); job empty, root exit <code>
//   [launcher] root exit unknown (error <n>)
//   [launcher] <reason> (error <n>)   (codes 120 and 121) or the usage text (code 123)
// Exit code: 0 or the root's code when the job is empty. The launcher's own failures use 120-124 (120 job setup, 121
// child could not start, 122 job not empty, 123 usage, 124 control or exit could not be confirmed). A root code in
// 120-125 is returned as 125, so those codes cannot be mistaken for the root's; the final line has its exact value.
#include <windows.h>
#include <sddl.h>
#include <cstring>
#include <string>
#include <vector>
namespace {
constexpr auto versionText = "xrb-dev-launcher 1\n";
constexpr DWORD codeJobSetup = 120, codeStart = 121, codeNotEmpty = 122, codeUsage = 123, codeReport = 124, codeRootCollision = 125;
constexpr DWORD emptyWaitMs = 10000;
void say(const std::string& text) {
  HANDLE h = GetStdHandle(STD_ERROR_HANDLE); DWORD n = 0;
  if (h && h != INVALID_HANDLE_VALUE) WriteFile(h, text.data(), DWORD(text.size()), &n, nullptr);
}
[[noreturn]] void fail(DWORD code, const std::string& reason) {
  const DWORD error = GetLastError();
  say("[launcher] " + reason + (code == codeUsage ? "" : " (error " + std::to_string(error) + ")") + "\n");
  ExitProcess(code);
}
bool space(wchar_t c) { return c == L' ' || c == L'\t'; }
struct Request { bool version = false; std::wstring pipe; std::wstring tail; };
bool validPipe(const std::wstring& name) {
  if (name.empty() || name.size() > 100) return false;
  for (wchar_t c : name)
    if (!(c >= L'0' && c <= L'9') && !(c >= L'a' && c <= L'z') && !(c >= L'A' && c <= L'Z') && c != L'.' && c != L'_' && c != L'-') return false;
  return true;
}
bool parse(const wchar_t* p, Request& out) {
  if (*p == L'"') { ++p; while (*p && *p != L'"') ++p; if (*p) ++p; } else while (*p && !space(*p)) ++p;
  for (;;) {
    while (space(*p)) ++p;
    if (!*p) return false;
    const wchar_t* start = p; while (*p && !space(*p)) ++p;
    const std::wstring token(start, p);
    if (token == L"--") { while (space(*p)) ++p; out.tail = p; return !out.tail.empty(); }
    if (token == L"--version") { out.version = true; return true; }
    if (token != L"--control-pipe") return false;
    while (space(*p)) ++p;
    const wchar_t* name = p; while (*p && !space(*p)) ++p;
    out.pipe.assign(name, p);
    if (!validPipe(out.pipe)) return false;
  }
}
bool isConsole(HANDLE h) { DWORD mode = 0; return h && h != INVALID_HANDLE_VALUE && GetConsoleMode(h, &mode); }
// The pipe is open to this logon session only: its logon SID is the only principal in the DACL.
bool logonOnly(SECURITY_ATTRIBUTES& attributes) {
  HANDLE token = nullptr; DWORD size = 0; bool ok = false;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token)) return false;
  GetTokenInformation(token, TokenGroups, nullptr, 0, &size);
  std::vector<unsigned char> groups(size);
  if (size && GetTokenInformation(token, TokenGroups, groups.data(), size, &size)) {
    auto list = reinterpret_cast<TOKEN_GROUPS*>(groups.data());
    for (DWORD i = 0; i < list->GroupCount && !ok; ++i) {
      if ((list->Groups[i].Attributes & SE_GROUP_LOGON_ID) != SE_GROUP_LOGON_ID) continue;
      LPWSTR sid = nullptr;
      if (ConvertSidToStringSidW(list->Groups[i].Sid, &sid)) {
        ok = ConvertStringSecurityDescriptorToSecurityDescriptorW((L"D:P(A;;GA;;;" + std::wstring(sid) + L")").c_str(), SDDL_REVISION_1,
          &attributes.lpSecurityDescriptor, nullptr) != 0;
        LocalFree(sid);
      }
    }
  }
  CloseHandle(token); return ok;
}
bool usable(HANDLE h) { return h && h != INVALID_HANDLE_VALUE && (GetFileType(h) != FILE_TYPE_UNKNOWN || GetLastError() == NO_ERROR); }
DWORD activeProcesses(HANDLE job) {
  JOBOBJECT_BASIC_ACCOUNTING_INFORMATION info{};
  return QueryInformationJobObject(job, JobObjectBasicAccountingInformation, &info, sizeof(info), nullptr) ? info.ActiveProcesses : DWORD(-1);
}
struct Control { HANDLE pipe; HANDLE stop; bool failed; DWORD error; };
bool ownerGone(DWORD error) { return error == ERROR_BROKEN_PIPE || error == ERROR_NO_DATA || error == ERROR_PIPE_NOT_CONNECTED; }
DWORD WINAPI control(void* arg) {
  auto c = static_cast<Control*>(arg);
  DWORD n = 0; char byte = 0;
  // A client that connected and closed at once (ERROR_NO_DATA) is the owner gone, a Stop like any later disconnect.
  if (!ConnectNamedPipe(c->pipe, nullptr) && GetLastError() != ERROR_PIPE_CONNECTED && !ownerGone(GetLastError())) { c->failed = true; c->error = GetLastError(); }
  else if (!WriteFile(c->pipe, "ready\n", 6, &n, nullptr) || n != 6) { if (!ownerGone(GetLastError())) { c->failed = true; c->error = GetLastError(); } }
  else if (!ReadFile(c->pipe, &byte, 1, &n, nullptr) && !ownerGone(GetLastError())) { c->failed = true; c->error = GetLastError(); }
  // A request or a closed pipe is a Stop. A pipe that cannot be served ends the run too, since it can no longer be
  // stopped, but it is reported as a failure.
  SetEvent(c->stop);
  return 0;
}
}
int wmain() {
  Request request;
  if (!parse(GetCommandLineW(), request)) fail(codeUsage, "usage: xrb-dev-launcher [--control-pipe <name>] -- <command line> | --version");
  if (request.version) { DWORD n = 0; WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), versionText, DWORD(strlen(versionText)), &n, nullptr); return 0; }

  HANDLE job = CreateJobObjectW(nullptr, nullptr);
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{}; limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  if (!job || !SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof(limits))) fail(codeJobSetup, "job setup failed");
  HANDLE stop = CreateEventW(nullptr, TRUE, FALSE, nullptr);
  HANDLE pipe = INVALID_HANDLE_VALUE;
  static Control ctl{};
  if (!stop) fail(codeJobSetup, "job setup failed: stop event");
  if (!request.pipe.empty()) {
    SECURITY_ATTRIBUTES access{sizeof(access), nullptr, FALSE};
    if (!logonOnly(access)) fail(codeJobSetup, "job setup failed: control pipe access");
    pipe = CreateNamedPipeW((L"\\\\.\\pipe\\" + request.pipe).c_str(), PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
      PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS, 1, 256, 256, 0, &access);
    LocalFree(access.lpSecurityDescriptor);
    if (pipe == INVALID_HANDLE_VALUE) fail(codeJobSetup, "job setup failed: control pipe");
  }

  // stdin is NUL. The IPC description is copied with entry 0 replaced, so the owner's stdin is never the child's.
  SECURITY_ATTRIBUTES inheritable{sizeof(inheritable), nullptr, TRUE};
  HANDLE nul = CreateFileW(L"NUL", GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, &inheritable, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
  if (nul == INVALID_HANDLE_VALUE) fail(codeStart, "child could not start: NUL");
  STARTUPINFOW own{}; own.cb = sizeof(own); GetStartupInfoW(&own);
  std::vector<unsigned char> reserved;
  std::vector<HANDLE> inherited{nul};
  auto inherit = [&](HANDLE h) {
    if (!SetHandleInformation(h, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT)) fail(codeStart, "child could not start: stream not inheritable");
    for (HANDLE known : inherited) if (known == h) return;
    inherited.push_back(h);
  };
  HANDLE out = GetStdHandle(STD_OUTPUT_HANDLE), err = GetStdHandle(STD_ERROR_HANDLE);
  if (!usable(out)) out = nullptr; else inherit(out);
  if (!usable(err)) err = nullptr; else inherit(err);
  if (own.cbReserved2 >= 4 && own.lpReserved2) {
    reserved.assign(own.lpReserved2, own.lpReserved2 + own.cbReserved2);
    UINT32 count = 0; memcpy(&count, reserved.data(), 4);
    if (size_t(4) + count + size_t(count) * sizeof(HANDLE) > reserved.size()) fail(codeStart, "child could not start: stdio description");
    for (UINT32 i = 0; i < count; ++i) {
      unsigned char& flags = reserved[4 + i]; HANDLE h;
      unsigned char* at = reserved.data() + 4 + count + size_t(i) * sizeof(HANDLE);
      memcpy(&h, at, sizeof(h));
      if (i == 0) { flags = 0x41; memcpy(at, &nul, sizeof(nul)); continue; }
      if ((flags & 1) && usable(h)) inherit(h); else flags = 0;
    }
  }
  std::wstring command = request.tail;
  STARTUPINFOEXW startup{}; startup.StartupInfo.cb = sizeof(startup);
  startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
  startup.StartupInfo.hStdInput = nul; startup.StartupInfo.hStdOutput = out; startup.StartupInfo.hStdError = err;
  startup.StartupInfo.cbReserved2 = WORD(reserved.size()); startup.StartupInfo.lpReserved2 = reserved.empty() ? nullptr : reserved.data();
  SIZE_T bytes = 0; InitializeProcThreadAttributeList(nullptr, 2, 0, &bytes);
  std::vector<unsigned char> storage(bytes); startup.lpAttributeList = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(storage.data());
  if (!InitializeProcThreadAttributeList(startup.lpAttributeList, 2, 0, &bytes)
      || !UpdateProcThreadAttribute(startup.lpAttributeList, 0, PROC_THREAD_ATTRIBUTE_JOB_LIST, &job, sizeof(job), nullptr, nullptr))
    fail(codeJobSetup, "job setup failed: job list");
  if (!UpdateProcThreadAttribute(startup.lpAttributeList, 0, PROC_THREAD_ATTRIBUTE_HANDLE_LIST, inherited.data(), inherited.size() * sizeof(HANDLE), nullptr, nullptr))
    fail(codeStart, "child could not start: handle list");

  PROCESS_INFORMATION child{};
  if (!CreateProcessW(nullptr, command.data(), nullptr, nullptr, TRUE, CREATE_SUSPENDED | (isConsole(out) || isConsole(err) ? 0 : CREATE_NO_WINDOW) | EXTENDED_STARTUPINFO_PRESENT,
      nullptr, nullptr, &startup.StartupInfo, &child)) fail(codeStart, "child could not start");
  BOOL inJob = FALSE;
  if (!IsProcessInJob(child.hProcess, job, &inJob) || !inJob) { TerminateProcess(child.hProcess, codeJobSetup); fail(codeJobSetup, "job setup failed: child is not in the job"); }
  if (ResumeThread(child.hThread) == DWORD(-1)) { TerminateJobObject(job, codeStart); fail(codeStart, "child could not start: resume"); }
  CloseHandle(child.hThread);
  CloseHandle(nul);
  if (pipe != INVALID_HANDLE_VALUE) {
    ctl = {pipe, stop, false, 0};
    if (!CreateThread(nullptr, 0, control, &ctl, 0, nullptr)) { ctl.failed = true; ctl.error = GetLastError(); SetEvent(stop); }
  }

  HANDLE waits[] = {child.hProcess, stop};
  const DWORD waited = WaitForMultipleObjects(2, waits, FALSE, INFINITE);
  // The control thread's result is read only when its event ended the wait (it writes before it signals); when the root
  // exited first, the root's exit is the result and a racing thread is ignored.
  const bool controlEnded = waited == WAIT_OBJECT_0 + 1;
  const bool controlFailed = controlEnded && ctl.failed;
  const bool stopped = controlEnded && !controlFailed;
  const DWORD waitError = waited == WAIT_FAILED ? GetLastError() : 0;
  // Every way out ends the whole job: leftovers of a root that exited on its own are killed like a Stop.
  TerminateJobObject(job, 1);
  const auto end = GetTickCount64() + emptyWaitMs;
  DWORD active = activeProcesses(job);
  while (active && GetTickCount64() < end) { Sleep(5); active = activeProcesses(job); }
  if (active) {
    say("[launcher] job not empty: " + (active == DWORD(-1) ? std::string("unknown number of") : std::to_string(active)) + " processes\n");
    ExitProcess(codeNotEmpty);
  }
  DWORD root = 0;
  if (waitError || WaitForSingleObject(child.hProcess, emptyWaitMs) != WAIT_OBJECT_0 || !GetExitCodeProcess(child.hProcess, &root)) {
    say("[launcher] root exit unknown (error " + std::to_string(waitError ? waitError : GetLastError()) + ")\n");
    ExitProcess(codeReport);
  }
  if (controlFailed) {
    say("[launcher] control pipe failed (error " + std::to_string(ctl.error) + "); job empty, root exit " + std::to_string(root) + "\n");
    ExitProcess(codeReport);
  }
  say("[launcher] job empty, root exit " + std::to_string(root) + (stopped ? ", stopped" : "") + "\n");
  ExitProcess(root >= codeJobSetup && root <= codeRootCollision ? codeRootCollision : root);
}
