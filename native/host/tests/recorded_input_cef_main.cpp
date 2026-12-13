// Real CEF transport/consumer fixture ONLY. No provider, Presenter, device, OS input or production mode switch.
#include "cef_client.h"
#include "host_channel.h"
#include <windows.h>
#include <fstream>
#include <iostream>
#include <algorithm>
#include <cstdio>
#include <cstring>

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
  bool holdGuard = false, holdReplies = false;
  std::string holdKind; // fixture-only per-kind receipt fault, never production authority
  struct Held { CefRefPtr<CefBrowser> browser; CefRefPtr<CefFrame> frame; CefProcessId source; CefRefPtr<CefProcessMessage> message; };
  std::vector<Held> held;
  size_t flush() { auto queue = std::move(held); held.clear(); for (auto& h : queue) HostClient::OnProcessMessageReceived(h.browser, h.frame, h.source, h.message); return queue.size(); }
  bool OnProcessMessageReceived(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message) override {
    const auto name = message->GetName().ToString();
    if ((holdReplies || !holdKind.empty()) && name == "recorded-input-packet") {
      const auto args = message->GetArgumentList();
      try {
        const auto packet = args->GetSize() == 4 ? recordedinput::parseLaneJson(args->GetString(3).ToString()) : recordedinput::Json::object();
        const auto type = packet.value("type", "");
        if (type == "reply" || type == "kind-result" && (holdKind.empty() || holdKind == "both" || packet.at("result").value("kind", "") == holdKind)) {
          held.push_back({browser, frame, source, message->Copy()}); std::cout << "@fixture consumer-held" << std::endl; return true;
        }
      } catch (...) {} // malformed packets still reach the real protocol validator
    }
    if ((holdGuard || !holdKind.empty() && (holdKind == "both" || name.starts_with("recorded-input-" + holdKind + "-"))) && name.starts_with("recorded-input-") && (name.ends_with("-armed") || name.ends_with("-done"))) {
      held.push_back({browser, frame, source, message->Copy()}); std::cout << "@fixture guard-held" << std::endl; return true;
    }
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
  const bool stereo = modes.is_object() && modes.value("stereo", false);
  if (modes.is_object()) modes = modes.at("modes");
  if (!modes.is_array() || modes.size() > 32) return 4;
  // Ordinary live HANDS channel for the real Runtime fixture; no provider/device is opened.
  channel::Server chan;
  if (!chan.start()) return 8;
  CefSettings settings; settings.no_sandbox = true; settings.windowless_rendering_enabled = true; settings.log_severity = LOGSEVERITY_DISABLE;
  CefString(&settings.root_cache_path) = argv[2];
  if (!CefInitialize(args, settings, app, nullptr)) return 5;
  bool done = false;
  CefRefPtr<FixtureClient> client(new FixtureClient(640, 480));
  // The real document-owned mouse sink; the view is this fixture's own windowless surface.
  client->recordedInputLane = recordedinput::BrowserBridge::create(bootstrap, [modes] { return modes; }, [client](int& w, int& h) { return client->viewSize(w, h); });
  if (!client->recordedInputLane) return 6;
  client->recordedInput = client->recordedInputLane->authority();
  client->onConsole = [&](const std::string& line) { std::cout << line << std::endl; if (line.starts_with("FIXTURE_DONE")) done = true; };
  client->onLoadError = [](const std::string&) { std::cout << "FIXTURE_LOAD_FAILED" << std::endl; };
  std::cout << "@recorded-input " << recordedinput::Json{{"version", 1}, {"url", client->recordedInputLane->url()}}.dump() << std::endl;
  auto info = CefDictionaryValue::Create(); info->SetInt("version", 1); info->SetBool("stereo", stereo); info->SetBool("recordedInputEnabled", true);
  auto display = CefDictionaryValue::Create(); display->SetDouble("widthM", .6); display->SetDouble("heightM", .34); display->SetDouble("tiltRad", 0); display->SetInt("pixelsW", 640); display->SetInt("pixelsH", 480); info->SetDictionary("display", display);
  auto eye = CefDictionaryValue::Create(); eye->SetInt("width", 640); eye->SetInt("height", 480); info->SetDictionary("eye", eye);
  auto chanInfo = CefDictionaryValue::Create(); chanInfo->SetString("url", chan.url()); info->SetDictionary("channel", chanInfo);
  CefWindowInfo window; window.SetAsWindowless(nullptr); CefBrowserSettings browserSettings; browserSettings.windowless_frame_rate = 30; // real input hit-testing needs compositor frames
  CefBrowserHost::CreateBrowser(window, client, argv[1], browserSettings, info, nullptr);
  const auto deadline = GetTickCount64() + 45000;
  // Fixture-only stdin commands stand in for the presenter (live window mouse) and app focus loss.
  HANDLE input = GetStdHandle(STD_INPUT_HANDLE); std::string pending;
  std::vector<uint8_t> liveHands; ULONGLONG nextHands = 0;
  const auto publishLiveHands = [&] {
    if (liveHands.empty()) return;
    const double capture = channel::hostTimeMs();
    std::memcpy(liveHands.data(), &capture, sizeof(capture));
    chan.publish(channel::kHands, liveHands.data(), liveHands.size());
  };
  auto command = [&](const std::string& line) {
    int x = 0, y = 0; char kind[16] = {};
    if (line == "hands-stream-stop") { liveHands.clear(); std::cout << "@fixture hands-stream-stop" << std::endl; return; }
    if (line.starts_with("hands-hex ") || line.starts_with("hands-stream-hex ")) {
      const bool stream = line.starts_with("hands-stream-hex ");
      const auto hex = line.substr(stream ? 17 : 10);
      if (hex.size() < 32 || hex.size() > 2048 || hex.size() % 2) return;
      std::vector<uint8_t> payload;
      for (size_t i = 0; i < hex.size(); i += 2) payload.push_back(static_cast<uint8_t>(std::stoul(hex.substr(i, 2), nullptr, 16)));
      if (stream) { liveHands = std::move(payload); publishLiveHands(); nextHands = GetTickCount64() + 16; }
      else chan.publish(channel::kHands, payload.data(), payload.size());
      std::cout << "@fixture hands-published" << std::endl; return;
    }
    if (line == "pause-on" || line == "pause-off") {
      const uint8_t paused = line == "pause-on" ? 1 : 0; chan.publish(channel::kPause, &paused, 1);
      std::cout << "@fixture " << line << std::endl; return;
    }
    if (line == "guard-hold" || line == "guard-release") { client->holdGuard = line == "guard-hold"; std::cout << "@fixture " << line << std::endl; return; }
    if (line == "consumer-hold" || line == "consumer-release") { client->holdReplies = line == "consumer-hold"; std::cout << "@fixture " << line << std::endl; return; }
    if (line.starts_with("kind-hold ")) { client->holdKind = line.substr(10); std::cout << "@fixture kind-hold " << client->holdKind << std::endl; return; }
    if (line == "guard-flush") { client->holdGuard = client->holdReplies = false; client->holdKind.clear(); std::cout << "@fixture guard-flush " << client->flush() << std::endl; return; }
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
    if (!liveHands.empty() && GetTickCount64() >= nextHands) { publishLiveHands(); nextHands = GetTickCount64() + 16; }
    DWORD available = 0;
    if (input && input != INVALID_HANDLE_VALUE && PeekNamedPipe(input, nullptr, 0, nullptr, &available, nullptr) && available) {
      char buffer[256]; DWORD read = 0;
      if (ReadFile(input, buffer, std::min<DWORD>(available, sizeof(buffer)), &read, nullptr)) pending.append(buffer, read);
      for (size_t at; (at = pending.find('\n')) != std::string::npos;) { command(pending.substr(0, at)); pending.erase(0, at + 1); }
    }
    Sleep(2);
  }
  client->close(); for (int i = 0; i < 500 && !client->closed(); ++i) { CefDoMessageLoopWork(); Sleep(2); }
  client->recordedInputLane->close(); client->recordedInputLane.reset(); client->recordedInput.reset(); client = nullptr; app = nullptr; CefShutdown(); chan.stop();
  return done ? 0 : 7;
}
