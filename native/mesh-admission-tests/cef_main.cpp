// Isolated real-CEF admission harness. Certificate pins are fixture-owned and
// exist only in this test executable; production has no certificate bypass.
#include <windows.h>
#include <bcrypt.h>
#include <iostream>
#include <fstream>
#include "cef_client.h"
#include "include/cef_parser.h"
#include "include/cef_ssl_info.h"
#include "include/cef_x509_certificate.h"
#include "packaged_mesh.h"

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
class App : public CefApp, public CefBrowserProcessHandler {
 public:
  App() : renderer(new HostRenderer) {}
  CefRefPtr<CefRenderProcessHandler> GetRenderProcessHandler() override { return renderer; }
  CefRefPtr<CefBrowserProcessHandler> GetBrowserProcessHandler() override { return this; }
  void OnBeforeCommandLineProcessing(const CefString&, CefRefPtr<CefCommandLine> command) override {
    command->AppendSwitch("disable-gpu"); command->AppendSwitch("disable-gpu-compositing");
    // Deliberately retain real mixed-content, certificate and local-network policy.
  }
  IMPLEMENT_REFCOUNTING(App);
 private: CefRefPtr<HostRenderer> renderer;
};
class Client : public HostClient {
 public:
  Client(std::string pin, std::string origin) : HostClient(640, 480), pin_(std::move(pin)), origin_(std::move(origin)) {}
  bool OnCertificateError(CefRefPtr<CefBrowser>, cef_errorcode_t, const CefString& url, CefRefPtr<CefSSLInfo> ssl, CefRefPtr<CefCallback> callback) override {
    // Explicit isolated test trust, limited to a pinned leaf and its exact origin.
    const auto text = url.ToString();
    if (text.rfind(origin_ + "/", 0) != 0 || !ssl || hash(ssl->GetX509Certificate()->GetDEREncoded()) != pin_) return false;
    callback->Continue(); return true;
  }
  IMPLEMENT_REFCOUNTING(Client);
 private: std::string pin_, origin_;
};
}
int main(int argc, char** argv) {
  CefMainArgs mainArgs(GetModuleHandleW(nullptr)); CefRefPtr<App> app(new App);
  if (int result = CefExecuteProcess(mainArgs, app, nullptr); result >= 0) return result;
  if (argc != 5) { std::cerr << "Expected URL, policy, fixture certificate pin and isolated cache\n"; return 2; }
  nlohmann::json record; std::ifstream input(argv[2]); input >> record;
  auto policy = meshpage::Policy::read(record, record.at("url"));
  if (!policy) return 3;
  CefSettings settings; settings.no_sandbox = true; settings.windowless_rendering_enabled = true;
  CefString(&settings.root_cache_path) = argv[4]; settings.log_severity = LOGSEVERITY_DISABLE;
  if (!CefInitialize(mainArgs, settings, app, nullptr)) return 4;
  bool done = false; int exchanges = 0;
  CefRefPtr<Client> client(new Client(argv[3], policy.origin));
  client->onConsole = [&](const std::string& line) { std::cout << line << std::endl; if (line.rfind("DONE ", 0) == 0) done = true; };
  client->onLoadError = [&](const std::string& line) { std::cout << "LOAD " << line << std::endl; };
  client->meshPage = std::make_shared<meshpage::BrowserBridge>(policy, [&](const std::string&, const nlohmann::json&, auto current) {
    meshpage::Reply reply; if (*current) { ++exchanges; reply.status = 200; const std::string text = "{\"admitted\":true}"; reply.body.assign(text.begin(), text.end()); } return reply;
  }, [] {});
  auto info = CefDictionaryValue::Create(); info->SetInt("version", 1); info->SetString("meshPublishedUrl", policy.url);
  CefWindowInfo window; window.SetAsWindowless(nullptr); CefBrowserSettings browserSettings; browserSettings.windowless_frame_rate = 60;
  CefBrowserHost::CreateBrowser(window, client, argv[1], browserSettings, info, nullptr);
  const auto deadline = GetTickCount64() + 20000;
  while (!done && GetTickCount64() < deadline) { CefDoMessageLoopWork(); Sleep(2); }
  client->close(); for (int i = 0; i < 500 && !client->closed(); ++i) { CefDoMessageLoopWork(); Sleep(2); }
  client->meshPage.reset(); client = nullptr; app = nullptr; CefShutdown();
  std::cout << "EXCHANGES " << exchanges << std::endl;
  return done ? 0 : 5;
}
