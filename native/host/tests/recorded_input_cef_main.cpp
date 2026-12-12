// Real CEF transport/consumer fixture ONLY. No provider, Presenter, device, OS input or production mode switch.
#include "cef_client.h"
#include <windows.h>
#include <fstream>
#include <iostream>
#include <algorithm>
#include <cstdio>

namespace {
class App : public CefApp {
 public:
  App() : renderer_(new HostRenderer) {}
  CefRefPtr<CefRenderProcessHandler> GetRenderProcessHandler() override { return renderer_; }
  void OnBeforeCommandLineProcessing(const CefString&, CefRefPtr<CefCommandLine> command) override {
    command->AppendSwitch("disable-gpu"); command->AppendSwitch("disable-gpu-compositing");
    // Keep normal origin/frame/network policy. The fixture serves plain loopback HTTP.
  }
  IMPLEMENT_REFCOUNTING(App);
 private: CefRefPtr<HostRenderer> renderer_;
};
// Fixture-only: `guard-hold` withholds the private guard's receipts (a stalled renderer) to prove deadlines;
// `guard-flush` replays the withheld receipts late, in order (a renderer that answers after abandonment).
class FixtureClient : public HostClient {
 public:
  using HostClient::HostClient;
  bool holdGuard = false;
  struct Held { CefRefPtr<CefBrowser> browser; CefRefPtr<CefFrame> frame; CefProcessId source; CefRefPtr<CefProcessMessage> message; };
  std::vector<Held> held;
  size_t flush() { auto queue = std::move(held); held.clear(); for (auto& h : queue) HostClient::OnProcessMessageReceived(h.browser, h.frame, h.source, h.message); return queue.size(); }
  bool OnProcessMessageReceived(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message) override {
    const auto name = message->GetName().ToString();
    if (holdGuard && name.starts_with("recorded-input-") && (name.ends_with("-armed") || name.ends_with("-done"))) { held.push_back({browser, frame, source, message->Copy()}); return true; }
    return HostClient::OnProcessMessageReceived(browser, frame, source, message);
  }
};
}
int main(int argc, char** argv) {
  const auto bootstrap = recordedinput::environment();
  CefMainArgs args(GetModuleHandleW(nullptr)); CefRefPtr<App> app(new App);
  if (int result = CefExecuteProcess(args, app, nullptr); result >= 0) return result;
  if (argc != 4 || !bootstrap.is_object() || bootstrap.at("root").at("url") != argv[1]) return 2;
  HANDLE tree = CreateJobObjectW(nullptr, nullptr); JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{}; limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  if (!tree || !SetInformationJobObject(tree, JobObjectExtendedLimitInformation, &limits, sizeof(limits)) || !AssignProcessToJobObject(tree, GetCurrentProcess())) return 3;
  recordedinput::Json modes;
  { std::ifstream file(argv[3]); const std::string text(std::istreambuf_iterator<char>(file), {}); modes = recordedinput::parseLaneJson(text); }
  if (!modes.is_array() || modes.size() > 32) return 4;
  CefSettings settings; settings.no_sandbox = true; settings.windowless_rendering_enabled = true; settings.log_severity = LOGSEVERITY_DISABLE;
  CefString(&settings.root_cache_path) = argv[2];
  if (!CefInitialize(args, settings, app, nullptr)) return 5;
  bool done = false;
  CefRefPtr<FixtureClient> client(new FixtureClient(640, 480));
  // The real document-owned mouse sink; the view is this fixture's own windowless surface.
  client->recordedInputLane = recordedinput::BrowserBridge::create(bootstrap, [modes] { return modes; }, [client](int& w, int& h) { return client->viewSize(w, h); },
    [client] { return client->focused(); });
  if (!client->recordedInputLane) return 6;
  client->recordedInput = client->recordedInputLane->authority();
  client->onConsole = [&](const std::string& line) { std::cout << line << std::endl; if (line.starts_with("FIXTURE_DONE")) done = true; };
  client->onLoadError = [](const std::string&) { std::cout << "FIXTURE_LOAD_FAILED" << std::endl; };
  std::cout << "@recorded-input " << recordedinput::Json{{"version", 1}, {"url", client->recordedInputLane->url()}}.dump() << std::endl;
  auto info = CefDictionaryValue::Create(); info->SetInt("version", 1); info->SetBool("stereo", false); info->SetBool("recordedInputEnabled", true);
  auto display = CefDictionaryValue::Create(); display->SetDouble("widthM", .6); display->SetDouble("heightM", .34); display->SetDouble("tiltRad", 0); display->SetInt("pixelsW", 640); display->SetInt("pixelsH", 480); info->SetDictionary("display", display);
  auto eye = CefDictionaryValue::Create(); eye->SetInt("width", 640); eye->SetInt("height", 480); info->SetDictionary("eye", eye);
  CefWindowInfo window; window.SetAsWindowless(nullptr); CefBrowserSettings browserSettings; browserSettings.windowless_frame_rate = 30; // real input hit-testing needs compositor frames
  CefBrowserHost::CreateBrowser(window, client, argv[1], browserSettings, info, nullptr);
  const auto deadline = GetTickCount64() + 45000;
  // Fixture-only stdin commands stand in for the presenter (live window mouse) and app focus loss.
  HANDLE input = GetStdHandle(STD_INPUT_HANDLE); std::string pending;
  // Fixture-only keyboard stand-ins. `kraw`/`ime-*` call the CEF routes directly (route probe only); `live-key` and
  // `live-ime` are the presenter's production paths through the lane fence (HostClient::key with a synthetic Win32
  // message; HostClient composition calls); `focus` is the presenter focus hook (and window focus loss with `value:false`).
  auto keyCommand = [&](const std::string& line) {
    const auto c = recordedinput::parseLaneJson(line); const std::string cmd = c.value("cmd", "");
    auto browser = client->browser(); if (!browser) return;
    auto wide = [](const std::string& s) { return CefString(s).ToWString(); };
    if (cmd == "kraw") {
      CefKeyEvent e; const std::string type = c.at("type");
      e.type = type == "down" ? KEYEVENT_RAWKEYDOWN : type == "up" ? KEYEVENT_KEYUP : KEYEVENT_CHAR;
      e.windows_key_code = c.at("vk"); e.native_key_code = c.at("scan"); e.modifiers = c.value("flags", 0u); e.is_system_key = c.value("sys", false);
      const auto ch = wide(c.value("char", std::string()));
      if (type == "char" && !ch.empty()) e.windows_key_code = ch[0];
      if (!ch.empty()) e.character = e.unmodified_character = ch[0];
      browser->GetHost()->SendKeyEvent(e);
    } else if (cmd == "ime-set") client->imeCompose(wide(c.at("text")), -1);
    else if (cmd == "ime-commit") client->imeCommit(wide(c.at("text")));
    else if (cmd == "ime-cancel") client->imeCancel();
    else if (cmd == "focus") {
      // presenter.onFocus: window focus loss also cancels replay-owned state natively.
      const bool value = c.at("value").get<bool>(); client->focus(value);
      if (!value) client->recordedInputLane->inputFocusLost();
    }
    else if (cmd == "live-key") {
      // The presenter's production path: the lane decides (muted while gated), then HostClient::key reads modifiers
      // through GetKeyState, so this thread's keyboard state carries the requested Shift/Ctrl/Alt (thread-local only).
      const std::string type = c.at("type"); const bool sys = c.value("sys", false);
      const UINT msg = type == "down" ? (sys ? WM_SYSKEYDOWN : WM_KEYDOWN) : type == "up" ? (sys ? WM_SYSKEYUP : WM_KEYUP) : (sys ? WM_SYSCHAR : WM_CHAR);
      const LPARAM l = 1 | (LPARAM(c.value("scan", 0)) << 16) | (c.value("ext", false) ? (1LL << 24) : 0) | (c.value("repeat", false) ? (1LL << 30) : 0) | (type == "up" ? (3LL << 30) : 0);
      BYTE keys[256] = {};
      const auto set = [&](int vk, bool down) { keys[vk] = down ? 0x80 : 0; };
      set(VK_SHIFT, c.value("shift", false)); set(VK_CONTROL, c.value("ctrl", false)); set(VK_MENU, c.value("alt", false));
      SetKeyboardState(keys);
      recordedinput::keyboard::LiveKey live;
      live.action = type == "down" ? live.Down : type == "up" ? live.Up : live.Char;
      live.vk = c.at("vk").get<int>(); live.scan = c.value("scan", 0) | (c.value("ext", false) ? 0xE000 : 0);
      const bool delivered = client->recordedInputLane->liveKey(live);
      if (delivered) client->key(msg, static_cast<WPARAM>(live.vk), l);
      std::cout << "@fixture live-key " << (delivered ? "delivered" : "muted") << std::endl; return;
    } else if (cmd == "live-ime") {
      // The presenter's IME path without an OS IME: the lane decides, then the HostClient composition calls run.
      using recordedinput::keyboard::LiveIme;
      const std::string kind = c.at("kind");
      const LiveIme ime = kind == "compose" ? LiveIme::Compose : kind == "commit" ? LiveIme::Commit : LiveIme::Cancel;
      const bool delivered = client->recordedInputLane->liveIme(ime);
      if (delivered) { if (kind == "compose") client->imeCompose(wide(c.at("text")), -1); else if (kind == "commit") client->imeCommit(wide(c.at("text"))); else client->imeCancel(); }
      std::cout << "@fixture live-ime " << (delivered ? "delivered" : "muted") << std::endl; return;
    } else if (cmd == "focus-lost") { client->recordedInputLane->inputFocusLost(c.value("window", true)); }
    std::cout << "@fixture " << cmd << std::endl;
  };
  auto command = [&](const std::string& line) {
    int x = 0, y = 0; char kind[16] = {};
    if (!line.empty() && line[0] == '{') { keyCommand(line); return; }
    if (line == "guard-hold" || line == "guard-release") { client->holdGuard = line == "guard-hold"; std::cout << "@fixture " << line << std::endl; return; }
    if (line == "guard-flush") { client->holdGuard = false; std::cout << "@fixture guard-flush " << client->flush() << std::endl; return; }
    if (int ms = 0; sscanf_s(line.c_str(), "takeover-deadline %d", &ms) == 1) { client->recordedInputLane->setTakeoverDeadline(ms); std::cout << "@fixture takeover-deadline" << std::endl; return; }
    if (line == "focus-lost") { client->recordedInputLane->inputFocusLost(); std::cout << "@fixture focus-lost" << std::endl; return; }
    if (sscanf_s(line.c_str(), "live-%15s %d %d", kind, static_cast<unsigned>(sizeof(kind)), &x, &y) != 3) return;
    const std::string k = kind; const bool down = k == "down", up = k == "up";
    recordedinput::mouse::LiveInput live; live.action = down ? live.Down : up ? live.Up : live.Move; live.button = 0;
    live.heldAfter = down ? 1 : 0; live.x = x; live.y = y;
    const bool delivered = client->recordedInputLane->liveMouse(live);
    if (delivered) {
      nativeinput::MouseInput in; in.x = x; in.y = y; in.button = nativeinput::kLeft;
      in.action = down ? nativeinput::MouseAction::Down : up ? nativeinput::MouseAction::Up : nativeinput::MouseAction::Move;
      in.flags = down ? nativeinput::kLeftButton : 0;
      client->mouse(in);
    }
    std::cout << "@fixture live " << k << " " << (delivered ? "delivered" : "muted") << std::endl;
  };
  while (!done && GetTickCount64() < deadline) {
    CefDoMessageLoopWork();
    DWORD available = 0;
    if (input && input != INVALID_HANDLE_VALUE && PeekNamedPipe(input, nullptr, 0, nullptr, &available, nullptr) && available) {
      char buffer[256]; DWORD read = 0;
      if (ReadFile(input, buffer, std::min<DWORD>(available, sizeof(buffer)), &read, nullptr)) pending.append(buffer, read);
      for (size_t at; (at = pending.find('\n')) != std::string::npos;) { command(pending.substr(0, at)); pending.erase(0, at + 1); }
    }
    Sleep(2);
  }
  client->close(); for (int i = 0; i < 500 && !client->closed(); ++i) { CefDoMessageLoopWork(); Sleep(2); }
  client->recordedInputLane->close(); client->recordedInputLane.reset(); client->recordedInput.reset(); client = nullptr; app = nullptr; CefShutdown();
  return done ? 0 : 7;
}
