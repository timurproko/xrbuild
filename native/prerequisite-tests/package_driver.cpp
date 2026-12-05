// External UI automation only: the production host receives no test filesystem/opener authority.
#include <windows.h>
#include <commdlg.h>
#include <dlgs.h>
#include <shlobj.h>
#include <filesystem>
#include <iostream>
#include <string>
#include <utility>
struct Search { DWORD pid; HWND window = nullptr; bool picker; };
BOOL CALLBACK find(HWND window, LPARAM value) {
  auto& search = *reinterpret_cast<Search*>(value); DWORD pid = 0; GetWindowThreadProcessId(window, &pid);
  if (pid != search.pid || !IsWindowVisible(window)) return TRUE;
  wchar_t name[128]{}; GetClassNameW(window, name, 128);
  if (search.picker ? std::wstring(name) == L"#32770" : std::wstring(name) == L"XRHostWindow") { search.window = window; return FALSE; }
  return TRUE;
}
int wmain(int argc, wchar_t** argv) {
  try {
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    if (argc < 3) return 2;
    Search search{DWORD(std::stoul(argv[1])), nullptr, std::wstring(argv[2]) == L"choose"};
    const auto deadline = GetTickCount64() + 10000;
    while (!search.window && GetTickCount64() < deadline) { EnumWindows(find, reinterpret_cast<LPARAM>(&search)); Sleep(20); }
    if (!search.window) throw std::runtime_error("owned native window not found");
    const std::wstring action = argv[2];
    if (!search.picker && action != L"close") {
      if (action == L"resize" && argc == 5) {
        ShowWindow(search.window, SW_RESTORE);
        RECT frame{0,0,std::stoi(argv[3]),std::stoi(argv[4])};
        AdjustWindowRectExForDpi(&frame, DWORD(GetWindowLongPtrW(search.window,GWL_STYLE)), FALSE,
                                DWORD(GetWindowLongPtrW(search.window,GWL_EXSTYLE)), GetDpiForWindow(search.window));
        SetWindowPos(search.window,nullptr,0,0,frame.right-frame.left,frame.bottom-frame.top,SWP_NOMOVE|SWP_NOZORDER|SWP_NOACTIVATE);
      } else if (action == L"maximise") ShowWindow(search.window, SW_MAXIMIZE);
      else if (action != L"bounds" && action != L"revealed") return 2;
      Sleep(150);
      std::pair<HWND,HWND> windows{search.window,nullptr};
      EnumChildWindows(search.window, [](HWND window, LPARAM value)->BOOL {
        auto& pair=*reinterpret_cast<std::pair<HWND,HWND>*>(value);
        if(GetParent(window)==pair.first && IsWindowVisible(window)){pair.second=window;return FALSE;}return TRUE;
      },reinterpret_cast<LPARAM>(&windows));
      if(action==L"revealed") {
        if(windows.second)throw std::runtime_error("setup surface still covers the app");
        std::cout << "PASS running app revealed" << std::endl;return 0;
      }
      if(!windows.second)throw std::runtime_error("owned full-client surface missing");
      RECT client{},surface{};GetClientRect(search.window,&client);GetWindowRect(windows.second,&surface);
      MapWindowPoints(nullptr,search.window,reinterpret_cast<POINT*>(&surface),2);
      std::cout << "{\"client\":[0,0," << client.right << "," << client.bottom << "],\"surface\":["
                << surface.left << "," << surface.top << "," << surface.right << "," << surface.bottom << "]}" << std::endl;
      return 0;
    }
    if (!search.picker) { PostMessageW(search.window, WM_CLOSE, 0, 0); return 0; }
    if (argc != 4) return 2;
    HWND types = nullptr; wchar_t label[256]{}, folder[32768]{};
    const auto ready = GetTickCount64() + 3000;
    while (GetTickCount64() < ready) {
      types = GetDlgItem(search.window, cmb1); SendMessageW(types, WM_GETTEXT, 256, reinterpret_cast<LPARAM>(label));
      if (types && SendMessageW(types, CB_GETCOUNT, 0, 0) == 1 && std::wstring(label) == L"ZIP archive (*.zip)") break;
      Sleep(20);
    }
    if (!types || SendMessageW(types, CB_GETCOUNT, 0, 0) != 1 || std::wstring(label) != L"ZIP archive (*.zip)") {
      wchar_t title[256]{}; GetWindowTextW(search.window, title, 256);
      std::wcerr << L"Picker title=" << title << L" filter=" << label << L" count=" << SendMessageW(types, CB_GETCOUNT, 0, 0) << std::endl;
      throw std::runtime_error("incorrect picker filter");
    }
    // Common-dialog private messages are not cross-process marshalled. Use an
    // exact owned-process buffer; standard WM_GETTEXT/WM_SETTEXT are marshalled.
    HANDLE process = OpenProcess(PROCESS_VM_OPERATION | PROCESS_VM_READ | PROCESS_VM_WRITE, FALSE, search.pid);
    if (!process) throw std::runtime_error("owned picker process unavailable");
    void* remote = VirtualAllocEx(process, nullptr, sizeof(folder), MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    const auto length = remote ? SendMessageW(search.window, CDM_GETFOLDERPATH, 32768, reinterpret_cast<LPARAM>(remote)) : 0;
    const bool copied = length > 0 && length < 32768 && ReadProcessMemory(process, remote, folder, sizeof(folder), nullptr);
    if (remote) VirtualFreeEx(process, remote, 0, MEM_RELEASE); CloseHandle(process);
    if (!copied) throw std::runtime_error("picker folder unavailable");
    PWSTR known = nullptr; std::filesystem::path expected; bool fallback = true;
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_Downloads, KF_FLAG_DEFAULT, nullptr, &known))) {
      std::error_code error;
      if (std::filesystem::is_directory(known,error)) { expected=known; fallback=false; }
      CoTaskMemFree(known); known=nullptr;
    }
    if (fallback) {
      if (FAILED(SHGetKnownFolderPath(FOLDERID_Documents, KF_FLAG_DEFAULT, nullptr, &known))) throw std::runtime_error("user folders unavailable");
      expected=known;CoTaskMemFree(known);
    }
    if (!std::filesystem::equivalent(folder, expected)) throw std::runtime_error("picker did not start in its declared user-folder default");
    const auto combo = GetDlgItem(search.window, 1148);
    auto edit = combo ? FindWindowExW(combo, nullptr, L"Edit", nullptr) : nullptr;
    if (!edit) EnumChildWindows(search.window, [](HWND window, LPARAM value) -> BOOL {
      wchar_t name[128]{}; GetClassNameW(window, name, 128);
      if (std::wstring(name) == L"Edit" && GetDlgCtrlID(window) == 1148) { *reinterpret_cast<HWND*>(value) = window; return FALSE; }
      return TRUE;
    }, reinterpret_cast<LPARAM>(&edit));
    if (!edit || !SendMessageW(edit, WM_SETTEXT, 0, reinterpret_cast<LPARAM>(argv[3]))) throw std::runtime_error("native filename control unavailable");
    PostMessageW(GetDlgItem(search.window, IDOK), BM_CLICK, 0, 0);
    std::cout << "PASS declared ZIP filter and " << (fallback ? "Documents fallback" : "Downloads default") << std::endl;
    return 0;
  } catch (const std::exception& e) { std::cerr << e.what() << std::endl; return 1; }
}
