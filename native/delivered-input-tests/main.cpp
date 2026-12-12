// Real off-screen browser fixture. Input commands exist only in this executable, never in the host.
#include <windows.h>
#include <filesystem>
#include <iostream>
#include <span>
#include "cef_client.h"
#include "app_scheme.h"
#include "native_input.h"
#include "status_report.h"
#include "include/cef_task.h"
#include "include/wrapper/cef_closure_task.h"
#include "include/base/cef_callback.h"

class FixtureApp : public CefApp {
 public:
  FixtureApp() : renderer_(new HostRenderer) {}
  CefRefPtr<CefRenderProcessHandler> GetRenderProcessHandler() override { return renderer_; }
  void OnBeforeCommandLineProcessing(const CefString&, CefRefPtr<CefCommandLine> command) override {
    command->AppendSwitch("disable-gpu"); command->AppendSwitch("disable-gpu-compositing");
  }
  IMPLEMENT_REFCOUNTING(FixtureApp);
 private: CefRefPtr<HostRenderer> renderer_;
};
class FixtureClient : public HostClient {
 public:
  FixtureClient() : HostClient(640, 480) {}
  void OnLoadEnd(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> frame, int) override { if (frame->IsMain()) std::cout << "@loaded\n"; }
  bool OnProcessMessageReceived(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message) override {
    if (!saved_ && message->GetName() == "app-delivered-data") { saved_ = message->Copy(); oldFrame_ = frame; }
    return HostClient::OnProcessMessageReceived(browser, frame, source, message);
  }
  void stale() { if (saved_ && browser() && deliveredInput) deliveredInput->message(browser(), oldFrame_, PID_RENDERER, saved_->Copy()); std::cout << "@stale-done\n"; }
  void forged() {
    auto frame = browser()->GetFrameByName("fixture-child"); auto message = CefProcessMessage::Create("app-delivered-hello");
    message->GetArgumentList()->SetString(0, "native-run"); message->GetArgumentList()->SetString(1, std::string(64, '0'));
    if (frame && deliveredInput) deliveredInput->message(browser(), frame, PID_RENDERER, message);
    std::cout << "@forged-done\n";
  }
  void clearTrace() { saved_ = nullptr; oldFrame_ = nullptr; }
  IMPLEMENT_REFCOUNTING(FixtureClient);
 private: CefRefPtr<CefProcessMessage> saved_; CefRefPtr<CefFrame> oldFrame_;
};
int main(int argc, char** argv) {
  setvbuf(stdout, nullptr, _IONBF, 0);
  const auto bootstrap = deliveredinput::environment();
  CefMainArgs args(GetModuleHandleW(nullptr)); CefRefPtr<FixtureApp> app(new FixtureApp);
  if (int code = CefExecuteProcess(args, app, nullptr); code >= 0) return code;
  if (argc != 3 || bootstrap.is_null()) return 2;
  HANDLE job = CreateJobObjectW(nullptr, nullptr); JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{}; limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  if (!job || !SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof(limits)) || !AssignProcessToJobObject(job, GetCurrentProcess())) return 3;
  CefSettings settings; settings.no_sandbox = true; settings.windowless_rendering_enabled = true; settings.log_severity = LOGSEVERITY_DISABLE;
  CefString(&settings.root_cache_path) = std::filesystem::path(argv[2]).wstring();
  if (!CefInitialize(args, settings, app, nullptr)) return 4;
  registerAppScheme(std::filesystem::path(argv[1]).wstring());
  CefRefPtr<FixtureClient> client(new FixtureClient);
  client->onConsole = [](const std::string& line) { std::cerr << "[fixture page] " << line << '\n'; };
  client->onLoadError = [](const std::string& line) { std::cerr << "[fixture load] " << line << '\n'; };
  client->deliveredInput = std::make_shared<deliveredinput::Browser>(bootstrap);
  // A real loopback host channel carrying the production command/result messages, routed as main.cpp routes them, so
  // the panel's own exchange reaches the observer hook. Results are also printed for direct fixture commands.
  channel::Server hostChannel;
  hostChannel.onMessage = [&client, &hostChannel](const uint8_t* d, size_t n) {
    for (const uint8_t type : {uint8_t(channel::kSetAppliedPause), uint8_t(channel::kAppliedPauseStatus)}) {
      std::string text; if (!decodeAppliedPause(d, n, type, &text)) continue;
      CefPostTask(TID_UI, CefCreateClosureTask(base::BindOnce([](CefRefPtr<FixtureClient> client, uint8_t type, std::string text, std::weak_ptr<void> from) {
        if (!client->deliveredInput) return; const auto json = nlohmann::json::parse(text, nullptr, false);
        if (type == channel::kSetAppliedPause) client->deliveredInput->setAppliedPause(json, from); else client->deliveredInput->appliedPauseStatus(json, from);
      }, client, type, std::move(text), hostChannel.sender()))); return;
    }
  };
  if (!hostChannel.start()) return 7;
  client->deliveredInput->onControl = [&hostChannel](const nlohmann::json& result, const std::weak_ptr<void>& to) { const auto text = result.dump(); std::cout << "@control " << text << '\n'; hostChannel.sendTo(to, channel::kPauseApplied, text.data(), text.size()); };
  std::cout << "@channel " << hostChannel.url() << '\n';
  if (!client->deliveredInput->start()) return 5;
  client->focus(true); // Virtual browser focus only: no foreground activation or OS input injection.
  std::cout << "@delivered " << client->deliveredInput->receipt().dump() << '\n';
  auto info = CefDictionaryValue::Create(); info->SetInt("version", 1); info->SetString("deliveredInputRun", bootstrap.at("runEpoch").get<std::string>());
  CefWindowInfo window; window.SetAsWindowless(nullptr); CefBrowserSettings browserSettings; browserSettings.windowless_frame_rate = 30;
  CefBrowserHost::CreateBrowser(window, client, bootstrap.at("routes").at(0).at("url").get<std::string>(), browserSettings, info, nullptr);
  const auto until = GetTickCount64() + 60000;
  bool done = false; std::string pending;
  while (!done && GetTickCount64() < until) {
    CefDoMessageLoopWork();
    DWORD available = 0;
    if (PeekNamedPipe(GetStdHandle(STD_INPUT_HANDLE), nullptr, 0, nullptr, &available, nullptr) && available) {
      char bytes[4096]; DWORD read = 0; if (ReadFile(GetStdHandle(STD_INPUT_HANDLE), bytes, (std::min)(DWORD(sizeof(bytes)), available), &read, nullptr)) pending.append(bytes, read);
    }
    if (pending.size() > 16384) { done = true; break; }
    size_t at;
    while ((at = pending.find('\n')) != std::string::npos) {
      const auto command = pending.substr(0, at); pending.erase(0, at + 1);
      if (command == "quit") { done = true; break; }
      if (!client->browser()) continue;
      if (command.starts_with("pause ") || command.starts_with("status ")) {
        const bool pause = command.starts_with("pause "); const auto json = nlohmann::json::parse(command.substr(pause ? 6 : 7), nullptr, false);
        if (pause) client->deliveredInput->setAppliedPause(json); else client->deliveredInput->appliedPauseStatus(json);
      }
      else if (command == "frames") client->browser()->GetMainFrame()->ExecuteJavaScript("console.log('fixture:frames:'+window.frameCount)", "https://app.local/fixture", 0);
      else if (command == "stale") client->stale();
      else if (command == "forged") client->forged();
      else if (command == "key") { client->key(WM_KEYDOWN, 'A', 0x001e0001); client->key(WM_CHAR, 'a', 0x001e0001); client->key(WM_KEYUP, 'A', 0xc01e0001); }
      else if (command == "mouse" || command == "wheel") {
        // Synthetic window-message values through the production translator and client; no OS input.
        struct Message { UINT m; WPARAM w; int x, y; };
        static const Message trace[] = {
          {WM_MOUSEMOVE, 0, 300, 200}, {WM_LBUTTONDOWN, MK_LBUTTON, 300, 200}, {WM_MOUSEMOVE, MK_LBUTTON, 320, 210}, {WM_LBUTTONUP, 0, 320, 210},
          {WM_RBUTTONDOWN, MK_RBUTTON | MK_SHIFT, 330, 220}, {WM_RBUTTONUP, MK_SHIFT, 330, 220}, {WM_MBUTTONDOWN, MK_MBUTTON, 340, 230}, {WM_MBUTTONUP, 0, 340, 230}};
        static const Message wheel[] = {{WM_MOUSEWHEEL, MAKEWPARAM(0, WORD(-WHEEL_DELTA)), 300, 200}, {WM_MOUSEHWHEEL, MAKEWPARAM(0, WHEEL_DELTA), 300, 200}};
        const bool moves = command == "mouse";
        for (const auto& t : moves ? std::span<const Message>(trace) : std::span<const Message>(wheel))
          if (const auto in = nativeinput::translate(t.m, t.w, MAKELPARAM(t.x, t.y), false)) client->mouse(*in);
      }
      else if (command == "ime") { client->imeCompose(L"\x306b", 1); client->imeCompose(L"\x306b\x307b", 2); client->imeCommit(L"\x65e5\x672c"); }
      else if (command == "edit-focus") client->focus(false), client->focus(true), client->browser()->GetMainFrame()->ExecuteJavaScript("document.getElementById('edit').focus();console.log('fixture:edit-focused:'+document.hasFocus()+':'+document.activeElement.id)", "https://app.local/fixture", 0);
      else if (command == "ime-provisional") client->imeCompose(L"provisional", 11);
      else if (command == "forge-end") client->browser()->GetMainFrame()->ExecuteJavaScript("document.getElementById('edit').dispatchEvent(new CompositionEvent('compositionend',{data:'provisional',bubbles:true}));console.log('fixture:forged-end')", "https://app.local/fixture", 0);
      else if (command == "capture-lost") {
        // Production translator + client: a held left button, then the same capture-loss call the window uses.
        for (const auto& [m, w] : {std::pair<UINT, WPARAM>{WM_MOUSEMOVE, 0}, {WM_LBUTTONDOWN, MK_LBUTTON}})
          if (const auto in = nativeinput::translate(m, w, MAKELPARAM(310, 205), false)) client->mouse(*in);
        client->captureLost();
      }
      else if (command == "capture-lost-late") {
        // Fixture-only delay: the down is counted as sent before the loss but delivered after the 250 ms deadline.
        client->deliveredInput->mouseTransitionSent(); client->captureLost();
      }
      else if (command == "replay-press" || command == "replay-press-devtools") {
        // The production replay sink, wired to the delivered source exactly as main.cpp wires the replay lane.
        const bool devtools = command == "replay-press-devtools"; const auto count = [&client] { if (client->deliveredInput) client->deliveredInput->mouseTransitionSent(); };
        for (const auto type : {recordedinput::mouse::NativeEvent::Down, recordedinput::mouse::NativeEvent::Up}) {
          recordedinput::mouse::NativeEvent e; e.type = type; e.button = 0; e.x = 310; e.y = 205; e.devtools = devtools;
          e.flags = type == recordedinput::mouse::NativeEvent::Down ? EVENTFLAG_LEFT_MOUSE_BUTTON : 0; e.buttons = type == recordedinput::mouse::NativeEvent::Down ? 1 : 0;
          recordedinput::injectReplayMouse(client->browser(), e, count);
        }
      }
      else if (command == "late-down") { CefMouseEvent e; e.x = 310; e.y = 205; e.modifiers = EVENTFLAG_LEFT_MOUSE_BUTTON; client->browser()->GetHost()->SendMouseClickEvent(e, MBT_LEFT, false, 1); }
      // Fixture-only hold: the native end of a committed composition is withheld until after the next one starts.
      else if (command == "ime-held") { client->imeCompose(L"held", 4); const auto saved = client->deliveredInput; client->deliveredInput = nullptr; client->imeCommit(L"held"); client->deliveredInput = saved; }
      else if (command == "ime-start") client->imeCompose(L"\x306b", 1);
      // Fixture-only delay: a composition whose private native start is withheld until `native-start` (after its DOM start).
      else if (command == "ime-start-late") { const auto saved = client->deliveredInput; client->deliveredInput = nullptr; client->imeCompose(L"\x306b", 1); client->deliveredInput = saved; }
      else if (command == "native-start") client->deliveredInput->compositionStarted();
      else if (command == "release-held") client->deliveredInput->compositionEnded(L"held");
      else if (command == "ime-finish") { client->imeCompose(L"\x306b\x307b", 2); client->imeCommit(L"\x65e5\x672c"); }
      else if (command == "stale-end") client->deliveredInput->compositionEnded(L"");
      else if (command == "forge-on-start") client->browser()->GetMainFrame()->ExecuteJavaScript("window.forgeOnStart=true;console.log('fixture:forge-armed')", "https://app.local/fixture", 0);
      else if (command == "release") { if (const auto in = nativeinput::translate(WM_LBUTTONUP, 0, MAKELPARAM(310, 205), false)) client->mouse(*in); }
      else if (command == "escaped") client->imeCommit(std::wstring(64000, L'"'));
      else if (command == "large") client->imeCommit(std::wstring(60000, L'x'));
      else if (command == "oversize") client->imeCommit(std::wstring(70000, L'y'));
      else if (command == "ime-cancel") { client->imeCompose(L"\x304b", 1); client->imeCancel(); }
      else if (command == "value") client->browser()->GetMainFrame()->ExecuteJavaScript("console.log('fixture:value:'+JSON.stringify(document.getElementById('edit').value))", "https://app.local/fixture", 0);
      else if (command == "block" || command == "unblock") client->browser()->GetMainFrame()->ExecuteJavaScript(command == "block" ? "window.blockEdit=true;console.log('fixture:blocked')" : "window.blockEdit=false", "https://app.local/fixture", 0);
      else if (command == "blur") client->focus(false);
      else if (command == "focus") client->focus(true);
      else if (command == "child") client->browser()->GetMainFrame()->LoadURL("https://app.local/child.html");
      else if (command == "root") client->browser()->GetMainFrame()->LoadURL("https://app.local/index.html");
      else if (command == "foreign") client->browser()->GetMainFrame()->LoadURL("https://app.local/foreign.html");
      else if (command == "untrusted") client->browser()->GetMainFrame()->ExecuteJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'untrusted',code:'KeyZ',bubbles:true}));document.dispatchEvent(new InputEvent('input',{data:'untrusted',inputType:'insertText',bubbles:true}));console.log('fixture:untrusted-done')", "https://app.local/fixture", 0);
      else if (command == "check") client->browser()->GetMainFrame()->ExecuteJavaScript("console.log(document.getElementById('edit').value==='a'?'fixture:edit-ok':'fixture:edit-failed')", "https://app.local/fixture", 0);
    }
    Sleep(2);
  }
  client->close(); for (int i = 0; i < 500 && !client->closed(); ++i) { CefDoMessageLoopWork(); Sleep(2); }
  hostChannel.stop(); client->clearTrace(); client->deliveredInput.reset(); client = nullptr; app = nullptr; CefShutdown();
  return done ? 0 : 6;
}
