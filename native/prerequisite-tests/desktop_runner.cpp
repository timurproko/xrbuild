// Test-only Windows GUI isolation. Never switches the owner's input desktop.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <bcrypt.h>
#include <algorithm>
#include <cstdio>
#include <string>
#include <vector>

namespace {
struct Handle {
  HANDLE value = nullptr;
  ~Handle() { if (value && value != INVALID_HANDLE_VALUE) CloseHandle(value); }
};
struct Desktop {
  HDESK value = nullptr;
  ~Desktop() { if (value) CloseDesktop(value); }
};
std::wstring name(HANDLE object) {
  DWORD bytes = 0;
  GetUserObjectInformationW(object, UOI_NAME, nullptr, 0, &bytes);
  std::vector<wchar_t> text(bytes / sizeof(wchar_t) + 1);
  if (!GetUserObjectInformationW(object, UOI_NAME, text.data(), bytes, &bytes)) return {};
  return text.data();
}
std::wstring quote(const std::wstring& value) {
  // cmd.exe parses its own switches and does not accept a quoted "/c".
  // Quote only arguments that require it, then use normal Windows escaping.
  if (!value.empty() && value.find_first_of(L" \t\r\n\v\"") == std::wstring::npos) return value;
  std::wstring result = L"\""; size_t slashes = 0;
  for (wchar_t c : value) {
    if (c == L'\\') { ++slashes; continue; }
    result.append(slashes * (c == L'\"' ? 2 : 1), L'\\'); slashes = 0;
    if (c == L'\"') result += L'\\';
    result += c;
  }
  result.append(slashes * 2, L'\\'); return result + L'\"';
}
int fail(const char* operation) {
  std::fprintf(stderr, "isolated desktop: %s (%lu)\n", operation, GetLastError()); return 125;
}
}
int wmain(int argc, wchar_t** argv) {
  SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX | SEM_NOOPENFILEERRORBOX);
  if (argc == 3 && std::wstring(argv[1]) == L"--assert") {
    const std::wstring expected = argv[2], current = name(GetThreadDesktop(GetCurrentThreadId()));
    Desktop input{OpenInputDesktop(0, FALSE, DESKTOP_READOBJECTS)};
    USEROBJECTFLAGS station{}; DWORD bytes = 0;
    const bool invisibleStation = GetUserObjectInformationW(GetProcessWindowStation(), UOI_FLAGS, &station, sizeof(station), &bytes)
                                  && !(station.dwFlags & WSF_VISIBLE);
    const std::wstring inputName = input.value ? name(input.value) : L"";
    const bool inactive = !inputName.empty() ? inputName != current : invisibleStation;
    if (!expected.starts_with(L"xrb-fixture-") || current != expected || !inactive)
      return fail("GUI tests require a private, inactive desktop");
    return 0;
  }
  if (argc < 3 || std::wstring(argv[1]) != L"--") {
    std::fprintf(stderr, "Usage: prerequisite-desktop-runner -- program [arguments]\n"); return 2;
  }
  unsigned char random[16];
  if (BCryptGenRandom(nullptr, random, sizeof(random), BCRYPT_USE_SYSTEM_PREFERRED_RNG) < 0) return fail("random name");
  std::wstring desktopName = L"xrb-fixture-";
  for (auto byte : random) { desktopName += L"0123456789abcdef"[byte >> 4]; desktopName += L"0123456789abcdef"[byte & 15]; }
  Desktop desktop{CreateDesktopW(desktopName.c_str(), nullptr, nullptr, 0, GENERIC_ALL, nullptr)};
  if (!desktop.value) return fail("CreateDesktop");
  Handle job{CreateJobObjectW(nullptr, nullptr)};
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{}; limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  if (!job.value || !SetInformationJobObject(job.value, JobObjectExtendedLimitInformation, &limits, sizeof(limits))) return fail("owned job");
  std::vector<std::wstring> entries;
  auto* inherited = GetEnvironmentStringsW();
  if (!inherited) return fail("environment");
  for (const wchar_t* p = inherited; *p; p += wcslen(p) + 1)
    if (_wcsnicmp(p, L"XRB_TEST_WINDOW_DESKTOP=", 24) != 0) entries.emplace_back(p);
  FreeEnvironmentStringsW(inherited);
  entries.push_back(L"XRB_TEST_WINDOW_DESKTOP=" + desktopName);
  std::sort(entries.begin(), entries.end(), [](const auto& a, const auto& b) { return _wcsicmp(a.c_str(), b.c_str()) < 0; });
  std::vector<wchar_t> environment;
  for (const auto& entry : entries) { environment.insert(environment.end(), entry.begin(), entry.end()); environment.push_back(0); }
  environment.push_back(0);
  std::wstring command;
  for (int i = 2; i < argc; ++i) { if (i > 2) command += L' '; command += quote(argv[i]); }
  STARTUPINFOW startup{}; startup.cb = sizeof(startup); startup.lpDesktop = desktopName.data();
  startup.dwFlags = STARTF_USESTDHANDLES;
  Handle input, output, error;
  const HANDLE self = GetCurrentProcess();
  auto inherit = [&](DWORD source, Handle& target) {
    const HANDLE original = GetStdHandle(source);
    if ((!original || original == INVALID_HANDLE_VALUE) && source == STD_INPUT_HANDLE) {
      SECURITY_ATTRIBUTES security{sizeof(security), nullptr, TRUE};
      target.value = CreateFileW(L"NUL", GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, &security, OPEN_EXISTING, 0, nullptr);
      return target.value != INVALID_HANDLE_VALUE;
    }
    return DuplicateHandle(self, original, self, &target.value, 0, TRUE, DUPLICATE_SAME_ACCESS) != FALSE;
  };
  if (!inherit(STD_INPUT_HANDLE, input) || !inherit(STD_OUTPUT_HANDLE, output) || !inherit(STD_ERROR_HANDLE, error)) return fail("standard handles");
  startup.hStdInput = input.value; startup.hStdOutput = output.value; startup.hStdError = error.value;
  PROCESS_INFORMATION process{};
  if (!CreateProcessW(nullptr, command.data(), nullptr, nullptr, TRUE,
      CREATE_SUSPENDED | CREATE_NO_WINDOW | CREATE_UNICODE_ENVIRONMENT, environment.data(), nullptr, &startup, &process)) return fail("CreateProcess");
  Handle child{process.hProcess}, thread{process.hThread};
  if (!AssignProcessToJobObject(job.value, child.value)) { TerminateProcess(child.value, 125); WaitForSingleObject(child.value, 5000); return fail("AssignProcessToJobObject"); }
  if (ResumeThread(thread.value) == DWORD(-1)) { TerminateJobObject(job.value, 125); return fail("ResumeThread"); }
  WaitForSingleObject(child.value, INFINITE);
  DWORD code = 125; GetExitCodeProcess(child.value, &code);
  // Includes abandoned app, picker, renderer and converter descendants on failure.
  TerminateJobObject(job.value, code);
  const auto deadline = GetTickCount64() + 5000;
  JOBOBJECT_BASIC_ACCOUNTING_INFORMATION accounting{};
  do {
    if (!QueryInformationJobObject(job.value, JobObjectBasicAccountingInformation, &accounting, sizeof(accounting), nullptr)) return fail("job cleanup");
    if (!accounting.ActiveProcesses) return static_cast<int>(code);
    Sleep(20);
  } while (GetTickCount64() < deadline);
  return fail("descendant cleanup deadline");
}
