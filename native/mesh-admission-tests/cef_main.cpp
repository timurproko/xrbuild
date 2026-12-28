// Isolated real-CEF admission harness. Certificate pins are fixture-owned and
// exist only in this test executable; production has no certificate bypass.
#include <windows.h>
#include <bcrypt.h>
#include <iostream>
#include <fstream>
#include "cef_client.h"
#include "include/cef_parser.h"
#include "include/cef_ssl_info.h"
#include "include/cef_version.h"
#include "include/cef_permission_handler.h"
#include "include/cef_x509_certificate.h"
#include "include/base/cef_callback.h"
#include "include/cef_task.h"
#include "include/wrapper/cef_closure_task.h"
#include "packaged_mesh.h"
#include "host_page_channel.h"
#include <filesystem>

namespace {
std::string hash(CefRefPtr<CefBinaryValue> binary) {
  if (!binary || binary->GetSize() > 65536) return "";
  std::vector<unsigned char> bytes(binary->GetSize()); binary->GetData(bytes.data(), bytes.size(), 0);
  BCRYPT_ALG_HANDLE alg = nullptr; BCRYPT_HASH_HANDLE h = nullptr; unsigned char digest[32];
  bool ok = !BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0) && !BCryptCreateHash(alg, &h, nullptr, 0, nullptr, 0, 0)
    && !BCryptHashData(h, bytes.data(), ULONG(bytes.size()), 0) && !BCryptFinishHash(h, digest, sizeof(digest), 0);
  if (h) BCryptDestroyHash(h); if (alg) BCryptCloseAlgorithmProvider(alg, 0);
  if (!ok) return "";
  std::string out; for (auto b : digest) { out += "0123456789abcdef"[b >> 4]; out += "0123456789abcdef"[b & 15]; } return out;
}
class FixtureRenderer : public HostRenderer {
 public:
  void OnBrowserCreated(CefRefPtr<CefBrowser> browser, CefRefPtr<CefDictionaryValue> extra) override {
    holdingConnect_ = extra && extra->GetBool("fixtureHoldConnect");
    HostRenderer::OnBrowserCreated(browser, extra);
  }
  bool OnProcessMessageReceived(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message) override {
    if (!holdingConnect_ || source != PID_BROWSER || message->GetName() != "app-mesh-response")
      return HostRenderer::OnProcessMessageReceived(browser, frame, source, message);
    auto args = message->GetArgumentList();
    auto body = args->GetSize() > 5 && args->GetType(5) == VTYPE_BINARY ? args->GetBinary(5) : nullptr;
    if (!body || args->GetInt(2) != 200 || body->GetSize() > 4096)
      return HostRenderer::OnProcessMessageReceived(browser, frame, source, message);
    std::string bytes(body->GetSize(), '\0'); body->GetData(bytes.data(), bytes.size(), 0);
    const auto hello = nlohmann::json::parse(bytes, nullptr, false);
    if (!hello.is_object() || !hello.contains("protocolVersion"))
      return HostRenderer::OnProcessMessageReceived(browser, frame, source, message);
    // Deliver the real first reply after its deadline but before the retry's, even if both exchanges finish quickly.
    if (held_.empty()) {
      CefRefPtr<FixtureRenderer> self(this);
      CefPostDelayedTask(TID_RENDERER, CefCreateClosureTask(base::BindOnce([](CefRefPtr<FixtureRenderer> renderer) {
        renderer->holdingConnect_ = false;
        for (const auto& reply : renderer->held_) {
          if (reply.frame->IsValid()) renderer->HostRenderer::OnProcessMessageReceived(reply.browser, reply.frame, PID_BROWSER, reply.message);
        }
        if (renderer->held_.front().frame->IsValid()) {
          auto frame = renderer->held_.front().frame;
          frame->ExecuteJavaScript("console.log('MESH held connect replies released')", frame->GetURL(), 0);
        }
        renderer->held_.clear();
      }, self)), 3000);
    }
    held_.push_back({browser, frame, message->Copy()});
    return true;
  }
 private:
  struct Reply { CefRefPtr<CefBrowser> browser; CefRefPtr<CefFrame> frame; CefRefPtr<CefProcessMessage> message; };
  bool holdingConnect_ = false;
  std::vector<Reply> held_;
};
class App : public CefApp, public CefBrowserProcessHandler {
 public:
  App() : renderer(new FixtureRenderer) {}
  CefRefPtr<CefRenderProcessHandler> GetRenderProcessHandler() override { return renderer; }
  CefRefPtr<CefBrowserProcessHandler> GetBrowserProcessHandler() override { return this; }
  void OnBeforeCommandLineProcessing(const CefString&, CefRefPtr<CefCommandLine> command) override {
    command->AppendSwitch("disable-gpu"); command->AppendSwitch("disable-gpu-compositing");
    // Deliberately retain real mixed-content, certificate and local-network policy.
  }
  IMPLEMENT_REFCOUNTING(App);
 private: CefRefPtr<HostRenderer> renderer;
};
class Client : public HostClient, public CefPermissionHandler {
 public:
  Client(std::string pin, std::string origin) : HostClient(640, 480), pin_(std::move(pin)), origin_(std::move(origin)) {}
  bool OnCertificateError(CefRefPtr<CefBrowser>, cef_errorcode_t, const CefString& url, CefRefPtr<CefSSLInfo> ssl, CefRefPtr<CefCallback> callback) override {
    // Explicit isolated test trust, limited to a pinned leaf and its exact origin.
    const auto text = url.ToString();
    CefURLParts parts;
    if (!CefParseURL(text, parts) || CefString(&parts.scheme) != "https"
      || (CefString(&parts.host) != "localhost" && CefString(&parts.host) != "127.0.0.1")
      || !ssl || hash(ssl->GetX509Certificate()->GetDEREncoded()) != pin_) return false;
    callback->Continue(); return true;
  }
  CefRefPtr<CefPermissionHandler> GetPermissionHandler() override { return this; }
  bool OnShowPermissionPrompt(CefRefPtr<CefBrowser>, uint64_t, const CefString& origin, uint32_t permissions, CefRefPtr<CefPermissionPromptCallback> callback) override {
    std::cout << "POLICY permission " << origin.ToString() << " bits=" << permissions << " denied" << std::endl;
    callback->Continue(CEF_PERMISSION_RESULT_DENY); return true;
  }
  std::function<void(CefRefPtr<CefFrame>)> afterLoad;
  void OnLoadEnd(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> frame, int) override { if (frame->IsMain() && afterLoad) afterLoad(frame); }
  IMPLEMENT_REFCOUNTING(Client);
 private: std::string pin_, origin_;
};
}
int main(int argc, char** argv) {
  CefMainArgs mainArgs(GetModuleHandleW(nullptr)); CefRefPtr<App> app(new App);
  if (int result = CefExecuteProcess(mainArgs, app, nullptr); result >= 0) return result;
  HANDLE tree = CreateJobObjectW(nullptr, nullptr); JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{}; limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  if (!tree || !SetInformationJobObject(tree, JobObjectExtendedLimitInformation, &limits, sizeof(limits)) || !AssignProcessToJobObject(tree, GetCurrentProcess())) return 6;
  if (argc != 5 && argc != 6 && argc != 7) { std::cerr << "Expected URL, policy, fixture certificate pin and isolated cache\n"; return 2; }
  nlohmann::json record; std::ifstream input(argv[2]); input >> record;
  auto policy = meshpage::Policy::read(record, record.at("url"));
  if (!policy) return 3;
  CefSettings settings; settings.no_sandbox = true; settings.windowless_rendering_enabled = true;
  CefString(&settings.root_cache_path) = argv[4]; settings.log_severity = LOGSEVERITY_DISABLE;
  if (!CefInitialize(mainArgs, settings, app, nullptr)) return 4;
  auto command = CefCommandLine::GetGlobalCommandLine();
  std::cout << "POLICY CEF " << CEF_VERSION << " disable-features=" << command->GetSwitchValue("disable-features").ToString()
    << " ignore-certificate-errors=" << command->HasSwitch("ignore-certificate-errors") << " disable-web-security=" << command->HasSwitch("disable-web-security") << std::endl;
  bool done = false; int exchanges = 0;
  channel::Server channel; channel.start();
  auto pageChannel = std::make_shared<HostPageChannel>(channel);
  std::unique_ptr<PackagedMesh> mesh;
  const bool policyOnly = argc == 7 && std::string(argv[6]) == "policy-only";
  const bool cadence = argc == 7 && std::string(argv[6]) == "cadence";
  const bool lateConnect = argc == 7 && std::string(argv[6]) == "late-connect";
  const auto packageRoot = argc == 6 || lateConnect ? std::filesystem::path(argv[5]) : std::filesystem::path{};
  uint64_t firstConnectAt = 0;
  int connectCount = 0;
  nlohmann::json firstConnect, firstHello;
  std::vector<char> hands;
  { std::ifstream stream((packageRoot.empty() ? std::filesystem::path(argv[2]).parent_path() : packageRoot) / "sample-hands.bin", std::ios::binary); hands.assign(std::istreambuf_iterator<char>(stream), {}); }
  CefRefPtr<Client> client(new Client(argv[3], policy.origin));
  client->onConsole = [&](const std::string& line) { std::cout << line << std::endl; if (line.rfind("DONE ", 0) == 0) done = true; };
  client->onLoadError = [&](const std::string& line) { std::cout << "LOAD " << line << std::endl; if (policyOnly) done = true; };
  if (policyOnly) {
    std::ifstream scriptFile(argv[5]); const std::string script(std::istreambuf_iterator<char>(scriptFile), {});
    client->afterLoad = [script](CefRefPtr<CefFrame> frame) { frame->ExecuteJavaScript(script, frame->GetURL(), 0); };
  }
  client->meshPage = std::make_shared<meshpage::BrowserBridge>(policy, [&](const std::string& route, const nlohmann::json& request, auto current) {
    meshpage::Reply reply;
    if (*current) {
      ++exchanges;
      if (!packageRoot.empty()) {
        if (!mesh) { mesh = std::make_unique<PackagedMesh>(); if (!mesh->startBridge(packageRoot, {{"version", 1}, {"manifest", "hand-mesh/mesh.json"}}, [current] { return current->load(); })) return reply; }
        const auto response = mesh->exchange(route, request);
        if (lateConnect && route == "/connect") {
          const auto hello = nlohmann::json::parse(response.body.begin(), response.body.end(), nullptr, false);
          if (++connectCount == 1) { firstConnectAt = GetTickCount64(); firstConnect = request; firstHello = hello; }
          std::cout << "MESH connect attempt=" << connectCount << " status=" << response.status << " elapsed-ms=" << GetTickCount64() - firstConnectAt;
          if (connectCount > 1) {
            std::cout << " same-epoch=" << (request.at("epoch") == firstConnect.at("epoch"))
              << " new-sequence=" << (request.at("sequence").get<int64_t>() > firstConnect.at("sequence").get<int64_t>())
              << " same-run=" << (hello.is_object() && firstHello.is_object() && hello.at("runId") == firstHello.at("runId"));
          }
          std::cout << std::endl;
        }
        return meshpage::Reply{response.status, response.state, response.statusText, response.body};
      }
      const auto delay = request.value("testDelayMs", 0); if (delay > 0 && delay <= 2000) Sleep(delay);
      reply.status = 200; const std::string text = "{\"admitted\":true}"; reply.body.assign(text.begin(), text.end());
    }
    return reply;
  }, [&] { pageChannel->drainRetired(); if (mesh) { std::cout << "MESH " << mesh->status() << std::endl; if (mesh->stop()) mesh.reset(); } },
    [pageChannel](const nlohmann::json& request, auto current) { return pageChannel->exchange(request, current); });
  auto info = CefDictionaryValue::Create(); info->SetInt("version", 1); info->SetString("meshPublishedUrl", policy.url);
  info->SetBool("stereo", false);
  // Test-only old WebSocket reference. No production host field is added.
  if (cadence) info->SetString("fixtureChannelUrl", channel.url());
  if (lateConnect) info->SetBool("fixtureHoldConnect", true);
  if (!packageRoot.empty()) {
    nlohmann::json config; std::ifstream configFile(packageRoot / "app.json"); if (configFile) { configFile >> config; if (config.contains("handProfile")) info->SetString("handProfileJson", config["handProfile"].dump()); }
  }
  auto display = CefDictionaryValue::Create(); display->SetDouble("widthM", .6); display->SetDouble("heightM", .34); display->SetDouble("tiltRad", 0); display->SetInt("pixelsW", 640); display->SetInt("pixelsH", 480); info->SetDictionary("display", display);
  auto eye = CefDictionaryValue::Create(); eye->SetInt("width", 640); eye->SetInt("height", 480); info->SetDictionary("eye", eye);
  CefWindowInfo window; window.SetAsWindowless(nullptr); CefBrowserSettings browserSettings; browserSettings.windowless_frame_rate = 60;
  CefBrowserHost::CreateBrowser(window, client, argv[1], browserSettings, info, nullptr);
  const auto deadline = GetTickCount64() + 40000;
  std::atomic<bool> publishing{true};
  std::thread producer([&] {
    HANDLE timer = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
    double next = 0;
    while (publishing) {
      const auto now = channel::hostTimeMs();
      if (hands.size() > 32 && now >= next) {
        next = now + (cadence ? 1000.0 / 120 : 8);
        memcpy(hands.data() + 16, &now, 8); channel.publish(channel::kHands, hands.data() + 16, hands.size() - 16);
      }
      if (timer) { LARGE_INTEGER due{}; due.QuadPart = -10000; SetWaitableTimer(timer, &due, 0, nullptr, nullptr, FALSE); WaitForSingleObject(timer, 1000); }
      else Sleep(1);
    }
    if (timer) CloseHandle(timer);
  });
  while (!done && GetTickCount64() < deadline) { CefDoMessageLoopWork(); Sleep(cadence ? 16 : 2); }
  publishing = false; producer.join();
  client->close(); for (int i = 0; i < 500 && !client->closed(); ++i) { CefDoMessageLoopWork(); Sleep(2); }
  client->meshPage.reset(); pageChannel.reset(); channel.stop(); client = nullptr; app = nullptr; CefShutdown();
  std::cout << "EXCHANGES " << exchanges << std::endl;
  return done ? 0 : 5;
}
