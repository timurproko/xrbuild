#include "prerequisite_dialog.h"
#include "prerequisite_lifecycle.h"
#include "include/cef_app.h"
#include "include/cef_command_line.h"
#include <commdlg.h>
#include <dlgs.h>
#include <iostream>
#include <thread>
using namespace prerequisite;
class App : public CefApp, public CefRenderProcessHandler, public CefBrowserProcessHandler {
 public:
  CefRefPtr<CefBrowserProcessHandler> GetBrowserProcessHandler() override { return this; }
  CefRefPtr<CefRenderProcessHandler> GetRenderProcessHandler() override { return this; }
  void OnBrowserCreated(CefRefPtr<CefBrowser> b, CefRefPtr<CefDictionaryValue> extra) override {
    dialogBrowserCreated(b, extra);
  }
  void OnBrowserDestroyed(CefRefPtr<CefBrowser> b) override { dialogBrowserDestroyed(b); }
  void OnContextCreated(CefRefPtr<CefBrowser> b, CefRefPtr<CefFrame> f, CefRefPtr<CefV8Context> c) override {
    dialogContextCreated(b, f, c);
  }
  void OnBeforeCommandLineProcessing(const CefString&, CefRefPtr<CefCommandLine> line) override {
    line->AppendSwitch("disable-gpu");
    line->AppendSwitch("no-proxy-server");
    line->AppendSwitch("disable-background-timer-throttling");
    line->AppendSwitch("disable-renderer-backgrounding");
    line->AppendSwitch("disable-backgrounding-occluded-windows");
    // Exercise the host's denial rather than Chromium's earlier gesture policy.
    line->AppendSwitch("disable-popup-blocking");
  }
  IMPLEMENT_REFCOUNTING(App);
};
static void require(bool b, const char* why) {
  if (!b) throw std::runtime_error(why);
}
int wmain(int argc, wchar_t** argv) {
  CefMainArgs args(GetModuleHandleW(nullptr));
  CefRefPtr<App> app = new App;
  int sub = CefExecuteProcess(args, app, nullptr);
  if (sub >= 0) return sub;
  if (argc != 2) return 2;
  HANDLE lifetime = CreateJobObjectW(nullptr, nullptr);
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION lifetimeLimits{};
  lifetimeLimits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  if (!lifetime ||
      !SetInformationJobObject(lifetime, JobObjectExtendedLimitInformation, &lifetimeLimits,
                               sizeof(lifetimeLimits)) ||
      !AssignProcessToJobObject(lifetime, GetCurrentProcess()))
    return 4;  // held until process exit
  auto bytes = readFile(argv[1], 1048576);
  auto config = Json::parse(bytes);
  auto root = std::filesystem::path(wide(config.at("root")));
  CefSettings settings;
  settings.no_sandbox = true;
  CefString(&settings.root_cache_path) = (root / L"cef-cache").wstring();
  CefString(&settings.log_file) = (root / L"cef.log").wstring();
  settings.log_severity = LOGSEVERITY_WARNING;
  if (!CefInitialize(args, settings, app, nullptr)) return 3;
  int exit = 0;
  Dialog dialog;
  bool cancel = false, hidden = false, installed = false;
  std::vector<std::wstring> openedHelp;
  std::shared_ptr<Store> store;
  std::shared_ptr<Lifecycle> lifecycle;
  try {
    auto wait = [&](auto condition) {
      auto start = GetTickCount64();
      while (GetTickCount64() - start < 10000) {
        CefDoMessageLoopWork();
        dialog.pump();
        MSG message;
        while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
          TranslateMessage(&message);
          DispatchMessageW(&message);
        }
        if (condition()) return;
        Sleep(5);
      }
      throw std::runtime_error("dialog fixture timeout");
    };
    Json manifest{{"prerequisite", config.at("prerequisite")}, {"files", config.at("files")}};
    store = std::make_shared<Store>(root / L"runtime/hand-mesh", manifest);
    store->testParent = root / wide("user-" + config.value("action", "install"));
    std::filesystem::create_directory(store->testParent);
    auto check = [store](const std::atomic<bool>& abort) { return store->check(abort); };
    auto convert = [store](const Bytes& input, const std::atomic<bool>& abort,
                           const std::function<void(const Json&)>& progress) {
      return store->install(input, abort, progress);
    };
    lifecycle = std::make_shared<Lifecycle>(config.at("prerequisite"), check, convert);
    lifecycle->start();
    wait([&] { return !lifecycle->state().at("busy").get<bool>(); });
    require(lifecycle->takePrompt(), "missing store offers one optional view");
    require(dialog.open(
                nullptr, root / L"runtime", config.at("prerequisite"), config.value("theme", "light"),
                [&](Bytes input, auto progress, auto done) {
                  const std::string expected =
                      config.value("action", "") == "invalid" ? "invalid" : "neutral";
                  require(input == Bytes(expected.begin(), expected.end()), "native selected bytes");
                  installed = true;
                  lifecycle->install(std::move(input), progress, done);
                },
                [&] {
                  cancel = true;
                  lifecycle->cancel();
                },
                [&] {
                  hidden = true;
                  lifecycle->hide();
                }),
            "open trusted dialog");
    // Test opener is compiled out of the production host; no automated native
    // test ever launches an external browser or supplies production URL authority.
    dialog.testHelpOpener([&](const std::wstring& url) { openedHelp.push_back(url); return true; });
    // Substitute known-folder resolution only, never the picker or selection.
    // This observes real OS defaults without creating/changing personal folders.
    const bool documentsFallback = config.value("action", "") == "documents";
    auto folderRoot = root / wide("picker-folders-" + config.value("action", "install"));
    auto downloads = folderRoot / L"Downloads", documents = folderRoot / L"Documents";
    std::filesystem::create_directories(documents);
    if (!documentsFallback) std::filesystem::create_directory(downloads);
    dialog.testPickerFolders(downloads, documents);
    auto pickerOptions = [&] {
      auto window = dialog.testPicker();
      auto types = GetDlgItem(window, cmb1);
      require(types != nullptr && SendMessageW(types, CB_GETCOUNT, 0, 0) == 1, "only the declared file type is offered");
      wchar_t text[256]{};
      GetWindowTextW(types, text, 256);
      require(std::wstring(text) == L"ZIP archive (*.zip)", "plugin archive type labels the real native filter");
      wchar_t folder[32768]{};
      const auto length = SendMessageW(window, CDM_GETFOLDERPATH, 32768, reinterpret_cast<LPARAM>(folder));
      require(length > 0 && length < 32768, "read actual native picker initial folder");
      require(std::filesystem::equivalent(folder, documentsFallback ? documents : downloads),
              "picker starts in Downloads or Documents, never installation/scratch or previous selection");
    };
    wait([&] {
      dialog.testExecute(
          "if(document.querySelector('dialog[open]'))__localPrerequisiteSend(JSON.stringify({id:1,action:'"
          "test',value:{ready:true,text:document.body.innerText}}))");
      return dialog.testResult().is_object();
    });
    std::cout << "shared view ready" << std::endl;
    require(
        dialog.testResult().at("text").get<std::string>().find("Install prerequisites") != std::string::npos,
        "shared dialog rendered");
    std::string action = config.value("action", "install");
    require(dialog.testResult().at("text").get<std::string>().find("XR Build") == std::string::npos,
            "neutral visible text");
    if (action.rfind("help", 0) == 0) {
      const auto original = config.at("prerequisite").contains("helpLink")
                                ? config.at("prerequisite").at("helpLink").at("url").get<std::string>() : "";
      config["prerequisite"]["helpLink"] = {{"text", "Changed"}, {"url", "https://other.invalid/"}};
      dialog.testSendHelp("https://other.invalid/");
      dialog.testSendHelp({{"url", "https://other.invalid/"}});
      dialog.testSendHelp(nullptr, "stale");
      dialog.testSendHelp(nullptr, "browser-process");
      dialog.testSendHelp(nullptr, "no-frame");
      require(openedHelp.empty(), "forged target, nonce, process or frame cannot open help");
      Dialog foreign;
      require(foreign.open(nullptr, root / L"runtime", config.at("prerequisite"), "light",
                           [](Bytes, auto, auto) {}, [] {}, [] {}), "foreign native dialog");
      foreign.testHelpOpener([&](const std::wstring&) { throw std::runtime_error("foreign opener"); return false; });
      wait([&] {
        foreign.testExecute("if(document.querySelector('dialog[open]'))__localPrerequisiteSend(JSON.stringify({id:1,action:'test',value:{ready:true}}))");
        return foreign.testResult().is_object() && foreign.testResult().value("ready", false);
      });
      dialog.testSendHelp(nullptr, "current", &foreign);
      require(openedHelp.empty(), "different real browser/frame cannot borrow dialog authority");
      foreign.close();
      if (action == "help-ui") {
        // Integration probe: the real shared link must reach the native bridge,
        // not just the test-only direct bridge function used by the owner probes.
        dialog.testExecute(
            "(()=>{const link=document.querySelector('[data-setup-help]');"
            "const state=()=>JSON.stringify({url:location.href,file:document.querySelector('[data-setup-file-name]').textContent,disabled:document.querySelector('[data-setup-install]').disabled,status:document.querySelector('.xrb-progress-status-icon').dataset.state});"
            "const before=state(),reply=__prerequisiteReply;"
            "globalThis.__prerequisiteReply=message=>{reply(message);if(message.value?.opened===true)__localPrerequisiteSend(JSON.stringify({id:90,action:'test',value:{helpReply:true,opened:true,url:location.href,sameState:state()===before,caption:link.textContent,href:link.getAttribute('href')}}))};"
            "link.click()})()");
      } else {
        dialog.testExecute(
            "__testOpenHelp().then(value=>__localPrerequisiteSend(JSON.stringify({id:90,action:'test',value:{helpReply:true,opened:value.opened,url:location.href}})))");
      }
      wait([&] { return dialog.testResult().value("helpReply", false); });
      if (action == "help-ui")
        require(dialog.testResult().at("sameState") == true &&
                    dialog.testResult().at("caption") == "Download here" &&
                    dialog.testResult().at("href").is_null(),
                "shared link opens through bridge without navigation authority or state changes");
      require(dialog.testResult().at("url") == "https://prerequisite.local/index.html", "help never navigates the host window");
      if (original.empty()) {
        require(openedHelp.empty() && dialog.testResult().at("opened") == false, "absent help opens nothing");
      } else {
        require(openedHelp == std::vector<std::wstring>{wide(original)} && dialog.testResult().at("opened") == true,
                "bridge opens only immutable native declaration through injected opener");
      }
      dialog.testExecute("window.open('https://other.invalid/', '_blank')");
      wait([&] { return dialog.testBlockedPopups() == 1; });
      require(!dialog.closed(), "popup remains blocked without replacing the dialog");
      if (action == "help-stale") {
        dialog.testNavigate();
        wait([&] { return dialog.closed(); });
        dialog.testSendHelp(nullptr);
        require(openedHelp.size() == 1, "retired dialog cannot open help");
      }
    } else if (action == "navigated") {
      dialog.testNavigate();
      wait([&] { return dialog.closed(); });
      require(hidden && !installed, "navigation revokes transport");
    } else if (action == "security") {
      dialog.testExecute(
          "(async()=>{let blocked=false;try{await "
          "fetch('https://foreign.invalid/"
          "input')}catch{blocked=true};__localPrerequisiteSend(JSON.stringify({id:9,action:'test',value:{"
          "blocked,one:document.querySelectorAll('dialog').length,appBridge:typeof __APP_HOST__}}))})()");
      wait([&] { return dialog.testResult().value("blocked", false); });
      require(dialog.testResult().at("one") == 1 && dialog.testResult().at("appBridge") == "undefined",
              "isolated local view only");
    } else if (action == "forged-done") {
      dialog.testExecute("__localPrerequisiteSend(JSON.stringify({id:91,action:'hide',value:{running:false,done:true}}))");
      wait([&] { return dialog.closed(); });
      require(hidden && !installed && lifecycle->state().at("suppressed") == true,
              "renderer Done alone cannot preserve or authorize an unavailable prerequisite");
    } else if (action == "closed") {
      dialog.testExecute(
          "document.querySelector('dialog').dispatchEvent(new Event('cancel',{cancelable:true}))");
      wait([&] { return dialog.closed(); });
      require(hidden && !cancel && !installed && lifecycle->state().at("suppressed") == true,
              "Escape retires native ownership without an adapter Cancel action");
    } else {
      dialog.testExecute(
          "[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Choose file')).click()");
      wait([&] { return dialog.testPicker() != nullptr; });
      std::cout << "picker ready" << std::endl;
      auto pickerReadyAt = GetTickCount64();
      wait([&] { return GetTickCount64() - pickerReadyAt > 500; });
      pickerOptions();
      HWND picker = dialog.testPicker();
      HWND combo = GetDlgItem(picker, 1148);
      HWND edit = combo ? FindWindowExW(combo, nullptr, L"Edit", nullptr) : nullptr;
      if (!edit) {
        EnumChildWindows(
            picker,
            [](HWND window, LPARAM value) -> BOOL {
              wchar_t name[128];
              GetClassNameW(window, name, 128);
              if (std::wstring(name) == L"Edit" && GetDlgCtrlID(window) == 1148) {
                *reinterpret_cast<HWND*>(value) = window;
                return FALSE;
              }
              return TRUE;
            },
            reinterpret_cast<LPARAM>(&edit));
      }
      require(edit != nullptr, "native filename edit");
      auto input = (root / L"input.zip").make_preferred().wstring();
      SetWindowTextW(edit, input.c_str());
      PostMessageW(GetDlgItem(picker, action == "choose-cancelled" ? IDCANCEL : IDOK), BM_CLICK, 0, 0);
      if (action == "choose-cancelled" || action == "oversized") {
        wait([&] { return dialog.testPicker() == nullptr; });
        dialog.testExecute(
            "__localPrerequisiteSend(JSON.stringify({id:11,action:'test',value:{empty:document.querySelector("
            "'[data-setup-install]').disabled}}))");
        wait([&] { return dialog.testResult().value("empty", false); });
        require(!installed && !cancel, "cancelled or oversized selection grants no install");
      } else {
        std::cout << "picker choice posted" << std::endl;
        dialog.testExecute("globalThis.__chosen=false");
        wait([&] {
          dialog.testExecute(
              "if(document.body.innerText.includes('input.zip'))__localPrerequisiteSend(JSON.stringify({id:2,"
              "action:'test',value:{chosen:true}}))");
          return dialog.testResult().value("chosen", false);
        });
        std::cout << "native choice delivered" << std::endl;
        if (action == "replace-cancelled") {
          // Selection is a native byte snapshot, not a remembered pathname.
          std::filesystem::remove(root / L"input.zip");
          writeFile(root / L"input.zip", Bytes{'c', 'h', 'a', 'n', 'g', 'e', 'd'});
          dialog.testExecute(
              "globalThis.__replacementReply=false;globalThis.__oldReply=__prerequisiteReply;"
              "globalThis.__prerequisiteReply=message=>{if(message.value===null)__replacementReply=true;"
              "__oldReply(message)};document.querySelector('[data-setup-choose]').click()");
          wait([&] { return dialog.testPicker() != nullptr; });
          const auto opened = GetTickCount64();
          wait([&] { return GetTickCount64() - opened > 500; });
          pickerOptions();
          auto cancelButton = GetDlgItem(dialog.testPicker(), IDCANCEL);
          require(cancelButton != nullptr, "replacement chooser Cancel");
          PostMessageW(cancelButton, BM_CLICK, 0, 0);
          wait([&] { return dialog.testPicker() == nullptr; });
          wait([&] {
            dialog.testExecute(
                "if(__replacementReply)__localPrerequisiteSend(JSON.stringify({id:12,action:'test',"
                "value:{retained:document.querySelector('[data-setup-file-name]').title==='input.zip'"
                "&&!document.querySelector('[data-setup-install]').disabled}}))");
            return dialog.testResult().value("retained", false);
          });
          require(!installed && !cancel, "replacement cancellation keeps the prior installable selection");
        }
        dialog.testExecute(
            "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Install').click()");
        wait([&] { return installed; });
        const bool dismissing = action == "hidden" || action == "escape-running" ||
                                action == "window-close" || action == "quit";
        if (action == "cancelled" || dismissing) {
          wait([&] {
            dialog.testExecute(
                "if(document.body.innerText.includes('Installing prerequisites'))"
                "__localPrerequisiteSend(JSON.stringify({id:15,action:'test',value:{running:true,"
                "noCancel:document.querySelector('[data-setup-cancel]').hidden,"
                "installDisabled:document.querySelector('[data-setup-install]').disabled,"
                "inRow:document.querySelector('[data-setup-install]').parentElement==="
                "document.querySelector('[data-setup-choose]').parentElement}}))");
            return dialog.testResult().value("running", false);
          });
          require(dialog.testResult().at("noCancel") == true &&
                      dialog.testResult().at("installDisabled") == true && dialog.testResult().at("inRow") == true,
                  "real packaged running view retains disabled row Install and no Cancel");
        }
        if (action == "cancelled")
          // Probe the internal native operation, never a nonexistent UI action.
          dialog.testExecute("__localPrerequisiteSend(JSON.stringify({id:91,action:'cancel',value:null}))");
        if (action == "hidden") dialog.testExecute("document.querySelector('[data-setup-x]').click()");
        if (action == "escape-running")
          dialog.testExecute("document.querySelector('dialog').dispatchEvent(new Event('cancel',{cancelable:true}))");
        if (action == "window-close") dialog.testCloseWindow();
        if (action == "quit") dialog.close();
        if (action == "quit") lifecycle->stop();
        if (dismissing) {
          wait([&] { return dialog.closed(); });
          require(hidden && !cancel, "dismissal stays distinct from the adapter Cancel action");
          wait([&] { return !lifecycle->state().at("busy").get<bool>(); });
          require(lifecycle->state().at("available") == false && !lifecycle->eligible(),
                  "dismissal cancels conversion and prevents late attachment");
          Lifecycle next(config.at("prerequisite"), check, convert);
          next.start();
          wait([&] { return !next.state().at("busy").get<bool>(); });
          require(!next.eligible() && next.takePrompt(), "next unprovisioned app recovers and offers reinstall");
          next.stop();
        } else {
          wait([&] {
            dialog.testExecute(
                "if(document.body.innerText.includes('Prerequisites are "
                "ready.')||document.body.innerText.includes('Install "
                "cancelled.')||document.body.innerText.includes('Install "
                "failed.'))__localPrerequisiteSend(JSON.stringify({id:3,action:'test',value:{text:document."
                "body.innerText,fileDisplay:getComputedStyle(document.querySelector('[data-setup-file]'))."
                "display}}))");
            return dialog.testResult()
                       .value("text", "")
                       .find(action == "cancelled" ? "Install cancelled."
                             : action == "invalid" ? "Install failed."
                                                   : "Prerequisites are ready.") != std::string::npos;
          });
          require(cancel == (action == "cancelled"), "Cancel distinguished from hide");
          if (action != "cancelled" && action != "invalid")
            require(dialog.testResult().at("fileDisplay") == "none", "Done hides entire file row");
          if (action == "invalid")
            require(!lifecycle->eligible() && dialog.testResult().at("fileDisplay") != "none",
                    "invalid input remains retryable and skeleton-only");
        }
      }
    }
    std::cout << "native shared dialog " << action << ": passed" << std::endl;
  } catch (const std::exception& e) {
    std::cerr << e.what() << std::endl;
    exit = 1;
  }
  std::cout << "fixture closing" << std::endl;
  dialog.close();
  if (lifecycle) lifecycle->stop();
  for (int i = 0; i < 200; ++i) {
    CefDoMessageLoopWork();
    Sleep(5);
  }
  app = nullptr;
  CefShutdown();
  return exit;
}
