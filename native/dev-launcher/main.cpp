// Dev launcher: starts one command inside its own Job Object before the command runs its first instruction, and exits
// only once that job is empty.
//
//   xrb-dev-launcher --version
//   xrb-dev-launcher [--control-pipe <name>] -- <command line>
//
// Command line: everything after the first standalone "--" reaches CreateProcessW byte for byte as the child's command
// line (never re-quoted), so a cmd.exe wrapper keeps its quoting and %VAR% expansion. The child inherits this process's
// environment and working directory unchanged.
// Streams: stdin is NUL. stdout and stderr are the launcher's own handles, inherited, so nothing is buffered or re-encoded.
// Node IPC: libuv describes extra stdio (the IPC pipe, with NODE_CHANNEL_FD in the environment) in STARTUPINFO's
// lpReserved2. It is passed on with every handle it names, so the child's channel is the owner's channel.
// Containment: KILL_ON_JOB_CLOSE, no breakaway. The child is created suspended and already in the job (job list
// attribute, which also nests inside a job this process is in), checked, then resumed. If any step fails, nothing runs.
// Stop: --control-pipe <name> makes the launcher own \\.\pipe\<name> (first instance, local clients only). Once the child
// runs it accepts one client and writes "ready\n". Any byte, or the client closing the pipe, is a Stop request: the job
// is terminated. Killing the launcher itself also kills the tree (job closes) but no report can follow.
// Exit: after the root exits on its own or on Stop, leftovers are terminated and the launcher waits for zero active
// processes. The final stderr line is the authoritative result:
//   [launcher] job empty, root exit <code>[, stopped]
//   [launcher] job not empty: <n> processes
//   [launcher] <reason> (error <n>)   (codes 120 and 121) or the usage text (code 123)
// Exit code: 0 or the root's code when the job is empty. The launcher's own failures use 120-123. A root code in
// 120-124 is returned as 124, so those codes cannot be mistaken for the root's; the final line has its exact value.
#include <windows.h>
#include <cstring>
#include <string>
#include <vector>
namespace {
constexpr auto versionText = "xrb-dev-launcher 1\n";
constexpr DWORD codeJobSetup = 120, codeStart = 121, codeNotEmpty = 122, codeUsage = 123, codeRootCollision = 124;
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
bool usable(HANDLE h) { return h && h != INVALID_HANDLE_VALUE && (GetFileType(h) != FILE_TYPE_UNKNOWN || GetLastError() == NO_ERROR); }
DWORD activeProcesses(HANDLE job) {
  JOBOBJECT_BASIC_ACCOUNTING_INFORMATION info{};
  return QueryInformationJobObject(job, JobObjectBasicAccountingInformation, &info, sizeof(info), nullptr) ? info.ActiveProcesses : DWORD(-1);
}
struct Control { HANDLE pipe; HANDLE stop; };
DWORD WINAPI control(void* arg) {
  auto c = static_cast<Control*>(arg);
  if (ConnectNamedPipe(c->pipe, nullptr) || GetLastError() == ERROR_PIPE_CONNECTED) {
    DWORD n = 0; char byte = 0;
    if (WriteFile(c->pipe, "ready\n", 6, &n, nullptr)) ReadFile(c->pipe, &byte, 1, &n, nullptr);
  }
  // A request, a closed pipe and a pipe that cannot be served all stop the run: the owner can no longer stop it otherwise.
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
  if (!stop) fail(codeJobSetup, "job setup failed: stop event");
  if (!request.pipe.empty()) {
    pipe = CreateNamedPipeW((L"\\\\.\\pipe\\" + request.pipe).c_str(), PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
      PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS, 1, 256, 256, 0, nullptr);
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
  if (!CreateProcessW(nullptr, command.data(), nullptr, nullptr, TRUE, CREATE_SUSPENDED | CREATE_NO_WINDOW | EXTENDED_STARTUPINFO_PRESENT,
      nullptr, nullptr, &startup.StartupInfo, &child)) fail(codeStart, "child could not start");
  BOOL inJob = FALSE;
  if (!IsProcessInJob(child.hProcess, job, &inJob) || !inJob) { TerminateProcess(child.hProcess, codeJobSetup); fail(codeJobSetup, "job setup failed: child is not in the job"); }
  if (ResumeThread(child.hThread) == DWORD(-1)) { TerminateJobObject(job, codeStart); fail(codeStart, "child could not start: resume"); }
  CloseHandle(child.hThread);
  CloseHandle(nul);
  if (pipe != INVALID_HANDLE_VALUE) {
    static Control ctl; ctl = {pipe, stop};
    if (!CreateThread(nullptr, 0, control, &ctl, 0, nullptr)) SetEvent(stop);
  }

  HANDLE waits[] = {child.hProcess, stop};
  const bool stopped = WaitForMultipleObjects(2, waits, FALSE, INFINITE) == WAIT_OBJECT_0 + 1;
  // Every way out ends the whole job: leftovers of a root that exited on its own are killed like a Stop.
  TerminateJobObject(job, 1);
  const auto end = GetTickCount64() + emptyWaitMs;
  DWORD active = activeProcesses(job);
  while (active && GetTickCount64() < end) { Sleep(5); active = activeProcesses(job); }
  if (active) {
    say("[launcher] job not empty: " + (active == DWORD(-1) ? std::string("unknown number of") : std::to_string(active)) + " processes\n");
    ExitProcess(codeNotEmpty);
  }
  WaitForSingleObject(child.hProcess, emptyWaitMs);
  DWORD root = 0; GetExitCodeProcess(child.hProcess, &root);
  say("[launcher] job empty, root exit " + std::to_string(root) + (stopped ? ", stopped" : "") + "\n");
  ExitProcess(root >= codeJobSetup && root <= codeRootCollision ? codeRootCollision : root);
}
