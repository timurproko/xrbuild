// Real CEF transport/consumer fixture ONLY. No provider, Presenter, device, OS input or production mode switch.
#include "cef_client.h"
#include <windows.h>
#include <fstream>
#include <iostream>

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
  CefRefPtr<HostClient> client(new HostClient(640, 480));
  client->recordedInputLane = recordedinput::BrowserBridge::create(bootstrap, [modes] { return modes; });
  if (!client->recordedInputLane) return 6;
  client->recordedInput = client->recordedInputLane->authority();
  client->onConsole = [&](const std::string& line) { std::cout << line << std::endl; if (line.starts_with("FIXTURE_DONE")) done = true; };
  client->onLoadError = [](const std::string&) { std::cout << "FIXTURE_LOAD_FAILED" << std::endl; };
  std::cout << "@recorded-input " << recordedinput::Json{{"version", 1}, {"url", client->recordedInputLane->url()}}.dump() << std::endl;
  auto info = CefDictionaryValue::Create(); info->SetInt("version", 1); info->SetBool("stereo", false); info->SetBool("recordedInputEnabled", true);
  auto display = CefDictionaryValue::Create(); display->SetDouble("widthM", .6); display->SetDouble("heightM", .34); display->SetDouble("tiltRad", 0); display->SetInt("pixelsW", 640); display->SetInt("pixelsH", 480); info->SetDictionary("display", display);
  auto eye = CefDictionaryValue::Create(); eye->SetInt("width", 640); eye->SetInt("height", 480); info->SetDictionary("eye", eye);
  CefWindowInfo window; window.SetAsWindowless(nullptr); CefBrowserSettings browserSettings; browserSettings.windowless_frame_rate = 1;
  CefBrowserHost::CreateBrowser(window, client, argv[1], browserSettings, info, nullptr);
  const auto deadline = GetTickCount64() + 45000;
  while (!done && GetTickCount64() < deadline) { CefDoMessageLoopWork(); Sleep(2); }
  client->close(); for (int i = 0; i < 500 && !client->closed(); ++i) { CefDoMessageLoopWork(); Sleep(2); }
  client->recordedInputLane->close(); client->recordedInputLane.reset(); client->recordedInput.reset(); client = nullptr; app = nullptr; CefShutdown();
  return done ? 0 : 7;
}
