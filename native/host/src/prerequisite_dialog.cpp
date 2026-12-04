#include "prerequisite_dialog.h"
#include "prerequisite_picker.h"
#include <commdlg.h>
#include <objbase.h>
#include <shellapi.h>
#pragma comment(lib, "shell32.lib")
#include <algorithm>
#include <deque>
#include <mutex>
#include <thread>
#include <optional>
#include "include/cef_app.h"
#include "include/cef_task.h"
#include "include/cef_client.h"
#include "include/cef_request_context.h"
#include "include/cef_request_context_handler.h"
#include "include/cef_request_handler.h"
#include "include/cef_resource_request_handler.h"
#include "include/cef_scheme.h"
#include "include/cef_stream.h"
#include "include/cef_v8.h"
#include "include/wrapper/cef_stream_resource_handler.h"
namespace prerequisite {
namespace {
constexpr char origin[] = "https://prerequisite.local/";
constexpr char view[] = "https://prerequisite.local/index.html";
std::map<int, std::string> enrolled;  // renderer-thread only, never populated from page messages
class CloseSurface : public CefTask {
  CefRefPtr<CefBrowser> browser_;
 public:
  explicit CloseSurface(CefRefPtr<CefBrowser> browser) : browser_(std::move(browser)) {}
  void Execute() override {
    // DoClose has returned. Destroy only this native child, never let CEF send
    // its default WM_CLOSE notification to the application's top-level window.
    if (browser_->IsValid()) {
      const auto window = browser_->GetHost()->GetWindowHandle();
      if (window && IsWindow(window)) DestroyWindow(window);
    }
  }
  IMPLEMENT_REFCOUNTING(CloseSurface);
};
class Sender : public CefV8Handler {
  CefRefPtr<CefFrame> frame_;
  std::string nonce_;

 public:
  Sender(CefRefPtr<CefFrame> f, std::string n) : frame_(f), nonce_(std::move(n)) {}
  bool Execute(const CefString&, CefRefPtr<CefV8Value>, const CefV8ValueList& args,
               CefRefPtr<CefV8Value>& result, CefString&) override {
    result = CefV8Value::CreateUndefined();
    if (!frame_->IsMain() || frame_->GetURL() != view || args.size() != 1 || !args[0]->IsString())
      return true;
    auto data = args[0]->GetStringValue();
    if (data.length() > 8192) return true;
    auto message = CefProcessMessage::Create("local-prerequisite");
    message->GetArgumentList()->SetString(0, nonce_);
    message->GetArgumentList()->SetString(1, data);
    frame_->SendProcessMessage(PID_BROWSER, message);
    return true;
  }
  IMPLEMENT_REFCOUNTING(Sender);
};
UINT_PTR CALLBACK pickerHook(HWND hwnd, UINT message, WPARAM, LPARAM data) {
  if (message == WM_INITDIALOG) {
    auto request = reinterpret_cast<OPENFILENAMEW*>(data);
    auto target = reinterpret_cast<std::pair<std::atomic<HWND>*, std::atomic<bool>*>*>(request->lCustData);
    HWND window = GetAncestor(hwnd, GA_ROOT);
    *target->first = window;
    if (*target->second) PostMessageW(window, WM_COMMAND, IDCANCEL, 0);
  }
  return 0;
}
}  // namespace
bool dialogBrowserCreated(CefRefPtr<CefBrowser> browser, CefRefPtr<CefDictionaryValue> extra) {
  if (!extra || !extra->HasKey("prerequisiteDialog")) return false;
  enrolled[browser->GetIdentifier()] = extra->GetString("prerequisiteDialog");
  return true;
}
void dialogBrowserDestroyed(CefRefPtr<CefBrowser> browser) { enrolled.erase(browser->GetIdentifier()); }
bool dialogContextCreated(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame,
                          CefRefPtr<CefV8Context> context) {
  auto it = enrolled.find(browser->GetIdentifier());
  if (it == enrolled.end()) return false;
  if (frame->IsMain() && frame->GetURL() == view)
    context->GetGlobal()->SetValue("__localPrerequisiteSend",
                                   CefV8Value::CreateFunction("send", new Sender(frame, it->second)),
                                   static_cast<cef_v8_propertyattribute_t>(V8_PROPERTY_ATTRIBUTE_READONLY |
                                                                           V8_PROPERTY_ATTRIBUTE_DONTDELETE));
  return true;
}
struct Dialog::State : std::enable_shared_from_this<Dialog::State> {
  class Client;
  class Factory;
  Json declaration;
#ifdef PREREQUISITE_TESTING
  Json testResult;
  int testBlockedPopups = 0;
  std::function<std::filesystem::path(bool)> testFolders;
#endif
  Files resources;
  std::string nonce = randomId(), theme, token;
  Bytes selected;
  Install install;
  std::wstring helpUrl;  // Copied once from the native-validated declaration, never from renderer messages.
  std::function<bool(const std::wstring&)> openHelp = [](const std::wstring& url) {
    return reinterpret_cast<INT_PTR>(ShellExecuteW(nullptr, L"open", url.c_str(), nullptr, nullptr, SW_SHOWNORMAL)) > 32;
  };
  std::function<void()> cancel, hide;
  CefRefPtr<CefBrowser> browser;
  HWND ownerWindow = nullptr;
  CefRefPtr<CefRequestContext> context;
  void fitOwner() {
    if (!ownerWindow || !browser || closing) return;
    RECT client{};
    if (GetClientRect(ownerWindow, &client))
      SetWindowPos(browser->GetHost()->GetWindowHandle(), HWND_TOP, 0, 0,
                   client.right, client.bottom, SWP_NOACTIVATE);
  }
  std::atomic<bool> closing = false;
  std::atomic<HWND> picker = nullptr;
  std::atomic<int> browserId = -1;
  std::thread chooser;
  std::atomic<bool> chooserDone = true;
  bool choosing = false, installing = false, hidden = false, completed = false, keepAvailable = false;
  std::mutex mutex;
  std::deque<std::function<void()>> queue;
  std::optional<std::pair<int, Json>> latestProgress;
  void postProgress(int id, Json value) {
    std::lock_guard lock(mutex);
    if (!closing) latestProgress = std::make_pair(id, std::move(value));
  }
  void post(std::function<void()> f) {
    std::lock_guard lock(mutex);
    if (!closing) queue.push_back(std::move(f));
  }
  void reply(int id, const Json& value, bool progress = false) {
    if (!browser || closing) return;
    Json message{{"id", id}, {progress ? "progress" : "value", value}};
    browser->GetMainFrame()->ExecuteJavaScript("globalThis.__prerequisiteReply(" + message.dump() + ")", view,
                                               0);
  }
  void revoke() {
    closing = true;
    if (!hidden) {
      hidden = true;
      // Closing a completed view is not dismissal of pending work. The host
      // already freshly validated publication; keep the acknowledged consumer
      // alive when the user reveals the app after Done.
      if (hide && !keepAvailable) hide();
    }
    token.clear();
    Bytes{}.swap(selected);
    {
      std::lock_guard lock(mutex);
      queue.clear();
      latestProgress.reset();
    }
    if (picker) PostMessageW(picker, WM_COMMAND, IDCANCEL, 0);
  }
  void dismiss() {
    revoke();
    if (browser) browser->GetHost()->CloseBrowser(true);
  }
  void choose(int id) {
    if (choosing || installing || completed) {
      reply(id, nullptr);
      return;
    }
    if (chooser.joinable()) chooser.join();
    choosing = true;
    chooserDone = false;
    // A cancelled/refused replacement returns null, which the shared view
    // intentionally treats as keeping its selection. Revoke only on successful
    // replacement (below), install consumption, or dialog dismissal.
    auto self = shared_from_this();
    HWND owner = browser->GetHost()->GetWindowHandle();
    chooser = std::thread([self, owner, id] {
      Json answer = nullptr;
      Bytes bytes;
      try {
        CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
        struct Apartment {
          ~Apartment() { CoUninitialize(); }
        } apartment;
        wchar_t file[32768]{};
        std::function<std::filesystem::path(bool)> folders;
#ifdef PREREQUISITE_TESTING
        folders = self->testFolders;
#endif
        auto initial = prerequisite::picker::folder(folders).make_preferred().wstring();
        if (initial.size() >= 32766) throw Error("permission");
        // lpstrInitialDir alone is overridden by Windows' per-application last
        // visited directory. Seed an explicit path with only the declared file
        // patterns; a trailing directory separator alone is an invalid filename.
        std::wstring pattern;
        for (const auto& extension : self->declaration.at("accept")) {
          if (!pattern.empty()) pattern += L";";
          pattern += L"*" + wide(extension.get<std::string>());
        }
        const auto initialFile = initial + L"\\" + pattern;
        if (initialFile.size() >= 32768) throw Error("permission");
        std::copy(initialFile.begin(), initialFile.end(), file);
        auto filter = prerequisite::picker::filter(self->declaration.at("accept"));
        std::pair<std::atomic<HWND>*, std::atomic<bool>*> hook{&self->picker, &self->closing};
        OPENFILENAMEW request{};
        request.lStructSize = sizeof(request);
        request.hwndOwner = owner;
        request.lpstrFilter = filter.c_str();
        request.nFilterIndex = 1;
        request.lpstrInitialDir = initial.c_str();
        request.lpstrFile = file;
        request.nMaxFile = 32768;
        request.Flags = OFN_EXPLORER | OFN_ENABLEHOOK | OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST |
                        OFN_NOCHANGEDIR | OFN_DONTADDTORECENT;
        request.lpfnHook = pickerHook;
        request.lCustData = reinterpret_cast<LPARAM>(&hook);
        const bool picked = !self->closing && GetOpenFileNameW(&request);
#ifdef PREREQUISITE_TESTING
        if (!picked) fprintf(stderr, "native picker dismissed (%lu)\n", CommDlgExtendedError());
#endif
        if (picked) {
#ifdef PREREQUISITE_TESTING
          fprintf(stderr, "native picker accepted\n");
#endif
          const auto driveType = GetDriveTypeW(std::filesystem::path(file).root_path().c_str());
          if (driveType != DRIVE_FIXED && driveType != DRIVE_REMOVABLE && driveType != DRIVE_CDROM)
            throw Error("permission");
          bytes = readFile(file, self->declaration.at("limits").at("archiveBytes").get<uint64_t>());
          auto name = utf8(std::filesystem::path(file).filename().wstring());
          if (wide(name).size() > 240) throw Error("format");
          answer = {{"token", randomId()}, {"name", name}, {"size", bytes.size()}};
        }
      } catch (...) {
#ifdef PREREQUISITE_TESTING
        fprintf(stderr, "native selection refused\n");
#endif
        answer = nullptr;
        bytes.clear();
      }
      self->picker = nullptr;
      self->chooserDone = true;
      self->post([self, id, answer = std::move(answer), bytes = std::move(bytes)]() mutable {
        self->choosing = false;
        if (!answer.is_null()) {
          self->token = answer.at("token");
          self->selected = std::move(bytes);
        }
        self->reply(id, answer);
      });
    });
  }
};
class Dialog::State::Factory : public CefSchemeHandlerFactory {
  std::shared_ptr<State> s_;

 public:
  explicit Factory(std::shared_ptr<State> s) : s_(std::move(s)) {}
  CefRefPtr<CefResourceHandler> Create(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame,
                                       const CefString&, CefRefPtr<CefRequest> request) override {
    auto url = request->GetURL().ToString();
    if (!browser || browser->GetIdentifier() != s_->browserId || !frame || !frame->IsMain() ||
        url.rfind(origin, 0) != 0 || request->GetMethod() != "GET")
      return nullptr;
    auto name = url.substr(sizeof(origin) - 1);
    auto it = s_->resources.find(name);
    if (it == s_->resources.end()) return nullptr;
    CefResponse::HeaderMap headers;
    headers.insert({"Cache-Control", "no-store"});
    headers.insert(
        {"Content-Security-Policy",
         "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; "
         "connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"});
    std::string mime = name.ends_with(".css")   ? "text/css"
                       : name.ends_with(".mjs") ? "text/javascript"
                                                : "text/html";
    return new CefStreamResourceHandler(200, "OK", mime, headers,
                                        CefStreamReader::CreateForData(it->second.data(), it->second.size()));
  }
  IMPLEMENT_REFCOUNTING(Factory);
};
class Dialog::State::Client : public CefClient,
                              public CefLifeSpanHandler,
                              public CefLoadHandler,
                              public CefRequestHandler,
                              public CefResourceRequestHandler,
                              public CefDisplayHandler {
  std::shared_ptr<State> s_;

 public:
  explicit Client(std::shared_ptr<State> s) : s_(std::move(s)) {}
  CefRefPtr<CefDisplayHandler> GetDisplayHandler() override { return this; }
  bool OnConsoleMessage(CefRefPtr<CefBrowser>, cef_log_severity_t, const CefString& message, const CefString&,
                        int) override {
#ifdef PREREQUISITE_TESTING
    fprintf(stderr, "dialog console: %s\n", message.ToString().c_str());
#endif
    return true;
  }
  CefRefPtr<CefLifeSpanHandler> GetLifeSpanHandler() override { return this; }
  CefRefPtr<CefLoadHandler> GetLoadHandler() override { return this; }
  CefRefPtr<CefRequestHandler> GetRequestHandler() override { return this; }
  void OnAfterCreated(CefRefPtr<CefBrowser> b) override {
    s_->browser = b;
    s_->browserId = b->GetIdentifier();
    s_->fitOwner();
    if (s_->closing) b->GetHost()->CloseBrowser(true);
  }
  bool DoClose(CefRefPtr<CefBrowser> browser) override {
    s_->revoke();
    if (s_->ownerWindow) {
      CefPostTask(TID_UI, new CloseSurface(browser));
      return true;
    }
    return false;
  }
  void OnBeforeClose(CefRefPtr<CefBrowser>) override {
    // Native window destruction can reach this hook without DoClose. Retire
    // authority on both paths; revoke is idempotent and never waits on workers.
    s_->revoke();
    s_->browserId = -1;
    s_->browser = nullptr;
    if (s_->context) s_->context->ClearSchemeHandlerFactories();
    s_->context = nullptr;
  }
  bool OnBeforePopup(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, int, const CefString&, const CefString&,
                     cef_window_open_disposition_t, bool, const CefPopupFeatures&, CefWindowInfo&,
                     CefRefPtr<CefClient>&, CefBrowserSettings&, CefRefPtr<CefDictionaryValue>&,
                     bool*) override {
#ifdef PREREQUISITE_TESTING
    ++s_->testBlockedPopups;
#endif
    return true;
  }
  bool OnBeforeBrowse(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> frame, CefRefPtr<CefRequest> request, bool,
                      bool) override {
#ifdef PREREQUISITE_TESTING
    fprintf(stderr, "dialog navigation %s\n", request->GetURL().ToString().c_str());
#endif
    if (!frame->IsMain() || request->GetURL() != view) {
      s_->dismiss();
      return true;
    }
    return false;
  }
  CefRefPtr<CefResourceRequestHandler> GetResourceRequestHandler(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>,
                                                                 CefRefPtr<CefRequest>, bool, bool,
                                                                 const CefString&, bool&) override {
    return this;
  }
  ReturnValue OnBeforeResourceLoad(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> frame,
                                   CefRefPtr<CefRequest> request, CefRefPtr<CefCallback>) override {
    auto url = request->GetURL().ToString();
    return !frame || !frame->IsMain() || request->GetMethod() != "GET" || url.rfind(origin, 0) != 0 ||
                   !s_->resources.count(url.substr(sizeof(origin) - 1))
               ? RV_CANCEL
               : RV_CONTINUE;
  }
  void OnLoadEnd(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> frame, int) override {
    if (!frame->IsMain() || frame->GetURL() != view || s_->closing) return;
#ifdef PREREQUISITE_TESTING
    fprintf(stderr, "dialog load completed\n");
#endif
    // Transport glue only: the template and all style declarations remain in the
    // audited shared bundle. No plugin markup, CSS or raw diagnostic is injected.
    std::string script =
        std::string(R"JS((()=>{const waiting=new Map();let sequence=0;globalThis.__prerequisiteReply=message=>{const job=waiting.get(message.id);if(!job)return;if(message.progress){job.progress?.(message.progress);return;}waiting.delete(message.id);job.resolve(message.value);};const call=(action,value,progress)=>new Promise(resolve=>{const id=++sequence;waiting.set(id,{resolve,progress});__localPrerequisiteSend(JSON.stringify({id,action,value}));});const bridge={choose:()=>call('choose',null),install:(token,progress)=>call('install',token,progress),cancel:()=>call('cancel',null),hide:value=>call('hide',value),openHelp:()=>call('open-help',null)};)JS") +
#ifdef PREREQUISITE_TESTING
        "globalThis.__testOpenHelp=bridge.openHelp;" +
#endif
        "document.documentElement.dataset.theme=" +
        Json(s_->theme).dump() +
        R"JS(;import('https://prerequisite.local/setup.mjs').then(module=>module.openPackagedSetup({prerequisite:)JS" +
        s_->declaration.dump() + R"JS(,bridge,document}));})())JS";
    frame->ExecuteJavaScript(script, view, 0);
  }
  bool OnProcessMessageReceived(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source,
                                CefRefPtr<CefProcessMessage> message) override {
    if (message->GetName() != "local-prerequisite") return false;
    if (source != PID_RENDERER || s_->closing || !s_->browser ||
        browser->GetIdentifier() != s_->browser->GetIdentifier() || !frame || !frame->IsMain() ||
        frame->GetURL() != view || frame->GetIdentifier() != browser->GetMainFrame()->GetIdentifier())
      return true;
    auto args = message->GetArgumentList();
    if (args->GetSize() != 2 || args->GetType(0) != VTYPE_STRING || args->GetType(1) != VTYPE_STRING ||
        args->GetString(0) != s_->nonce || args->GetString(1).length() > 8192)
      return true;
    int callId = 0;
    bool installRequest = false;
    try {
      auto j = Json::parse(args->GetString(1).ToString());
      keys(j, {"id", "action", "value"}, {"id", "action", "value"});
      if (!j.at("id").is_number_integer() || j.at("id").get<double>() < 1 ||
          j.at("id").get<double>() > 2147483647)
        throw Error("format");
      int id = j.at("id");
      callId = id;
      auto action = j.at("action").get<std::string>();
#ifdef PREREQUISITE_TESTING
      if (action == "test") {
        s_->testResult = j.at("value");
        return true;
      }
#endif
      if (action == "open-help") {
        // No target operand exists. A page cannot alter the immutable native URL,
        // and absent/forged help never falls back to navigation or a popup.
        const bool opened = j.at("value").is_null() && !s_->helpUrl.empty() && s_->openHelp(s_->helpUrl);
        s_->reply(id, {{"opened", opened}});
      } else if (action == "choose" && j.at("value").is_null())
        s_->choose(id);
      else if (action == "cancel" && j.at("value").is_null()) {
        if (s_->cancel) s_->cancel();
        s_->reply(id, Json::object());
      } else if (action == "hide") {
        keys(j.at("value"), {"running", "done"}, {"running", "done"});
        if (!j.at("value").at("running").is_boolean() || !j.at("value").at("done").is_boolean())
          throw Error("format");
        s_->keepAvailable = j.at("value").at("done") == true && j.at("value").at("running") == false &&
                            s_->completed && !s_->installing;
        s_->dismiss();
      } else if (action == "install" && !s_->completed && !s_->installing && !s_->choosing && j.at("value").is_string() &&
                 !s_->token.empty() && j.at("value") == s_->token) {
        installRequest = true;
        s_->installing = true;
        auto state = s_;
        auto bytes = s_->selected;
        s_->install(
            std::move(bytes), [state, id](Json p) { state->postProgress(id, std::move(p)); },
            [state, id](Json result) {
              state->post([state, id, result] {
                state->installing = false;
                state->completed = result.value("state", "") == "available";
                if (state->completed) {
                  state->token.clear();
                  Bytes{}.swap(state->selected);
                }
                state->reply(id, {{"state", result.value("state", "") == "available"   ? "available"
                                            : result.value("state", "") == "cancelled" ? "cancelled"
                                                                                       : "failed"}});
              });
            });
      } else if (action == "install")
        s_->reply(id, {{"state", "failed"}});
    } catch (...) {
      // Framework/transport failures are optional-feature failures, never raw
      // child text and never a permanently running install in this view.
      if (installRequest) s_->installing = false;
      if (!s_->chooser.joinable()) s_->choosing = false;
      if (callId > 0) try {
          s_->reply(callId, {{"state", "failed"}});
        } catch (...) {
        }
    }
    return true;
  }
  IMPLEMENT_REFCOUNTING(Client);
};
Dialog::Dialog() = default;
Dialog::~Dialog() { close(); }
bool Dialog::open(HWND owner, const std::filesystem::path& runtimeRoot, const Json& raw,
                  const std::string& theme, Install install, std::function<void()> cancel,
                  std::function<void()> hide) {
  if (state_) return false;
  try {
    auto s = std::make_shared<State>();
    s->declaration = declaration(raw);
    if (s->declaration.contains("helpLink"))
      s->helpUrl = wide(s->declaration.at("helpLink").at("url").get<std::string>());
    s->install = std::move(install);
    s->cancel = std::move(cancel);
    s->hide = std::move(hide);
    s->theme = theme == "light" || theme == "dark" ? theme : "system";
    s->ownerWindow = owner;
    const auto& files = s->declaration.at("resources").at("files");
    uint64_t total = 0;
    for (auto& [name, digest] : files.items()) {
      if (name.find('/') != std::string::npos) throw Error("integrity");
      auto b = readFile(runtimeRoot / L"prerequisites" / wide(name), 4 * 1024 * 1024 - total);
      total += b.size();
      if (hash(b) != digest.get<std::string>()) throw Error("integrity");
      s->resources[name] = std::move(b);
    }
    if (!s->resources.count("index.html") || !s->resources.count("setup.mjs")) throw Error("integrity");
    CefRequestContextSettings contextSettings;
    s->context = CefRequestContext::CreateContext(contextSettings, nullptr);
    s->context->RegisterSchemeHandlerFactory("https", "prerequisite.local", new State::Factory(s));
    CefWindowInfo wi;
    if (owner) {
      RECT client{};
      if (!GetClientRect(owner, &client)) throw Error("permission");
      wi.SetAsChild(owner, CefRect(0, 0, client.right, client.bottom));
    } else {
      // Standalone native harness only; real packages always supply their owner.
      wi.SetAsPopup(nullptr, L"Install prerequisites");
      wi.style = WS_POPUP | WS_VISIBLE;
      wi.ex_style = WS_EX_TOOLWINDOW;
      RECT screen{};
      SystemParametersInfoW(SPI_GETWORKAREA, 0, &screen, 0);
      int width = std::min(960L, screen.right - screen.left), height = std::min(640L, screen.bottom - screen.top);
      wi.bounds = CefRect(screen.left + (screen.right - screen.left - width) / 2,
                          screen.top + (screen.bottom - screen.top - height) / 2, width, height);
    }
    // Match the native owner's Alloy OSR app. An unowned standalone harness
    // retains CEF's default window runtime and ordinary top-level close handling.
    if (owner) wi.runtime_style = CEF_RUNTIME_STYLE_ALLOY;
    CefBrowserSettings settings;
    CefRefPtr<CefDictionaryValue> extra = CefDictionaryValue::Create();
    extra->SetString("prerequisiteDialog", s->nonce);
    state_ = s;
    if (!CefBrowserHost::CreateBrowser(wi, new State::Client(s), view, settings, extra, s->context)) {
      s->context = nullptr;
      state_.reset();
      return false;
    }
    return true;
  } catch (...) {
    return false;
  }
}
void Dialog::resize() { if (state_) state_->fitOwner(); }
void Dialog::pump() {
  if (!state_) return;
  std::deque<std::function<void()>> queue;
  std::optional<std::pair<int, Json>> progress;
  {
    std::lock_guard lock(state_->mutex);
    queue.swap(state_->queue);
    progress.swap(state_->latestProgress);
  }
  if (progress && !state_->closing) state_->reply(progress->first, progress->second, true);
  for (auto& f : queue)
    if (!state_->closing) f();
}
void Dialog::close() {
  if (!state_) return;
  auto s = state_;
  s->dismiss();
  if (s->chooser.joinable()) {
    // The native picker re-enables its CEF owner on return. Do not deadlock that
    // cross-thread window message by joining while the owning UI stops pumping.
    auto start = GetTickCount64();
    while (!s->chooserDone && GetTickCount64() - start < 2000) {
      if (s->picker) PostMessageW(s->picker, WM_COMMAND, IDCANCEL, 0);
      CancelSynchronousIo(s->chooser.native_handle());
      CefDoMessageLoopWork();
      MSG message;
      while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
        TranslateMessage(&message);
        DispatchMessageW(&message);
      }
      Sleep(5);
    }
    if (s->chooserDone)
      s->chooser.join();
    else
      s->chooser.detach();  // revoked state remains owned by the closing picker
  }
  // CEF requires every browser/request-context observer to retire before
  // CefShutdown. This is owner teardown, not the responsive X/Escape callback.
  const auto deadline = GetTickCount64() + 2000;
  while (s->browser && GetTickCount64() < deadline) {
    CefDoMessageLoopWork();
    MSG message;
    while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
      TranslateMessage(&message);
      DispatchMessageW(&message);
    }
    Sleep(5);
  }
  state_.reset();
}
bool Dialog::closed() const { return !state_ || state_->closing; }
#ifdef PREREQUISITE_TESTING
void Dialog::testExecute(const std::string& code) {
  if (state_ && state_->browser) state_->browser->GetMainFrame()->ExecuteJavaScript(code, view, 0);
}
void Dialog::testNavigate() {
  if (state_ && state_->browser) state_->browser->GetMainFrame()->LoadURL("https://foreign.invalid/");
}
void Dialog::testCloseWindow() {
  if (state_ && state_->browser)
    PostMessageW(GetAncestor(state_->browser->GetHost()->GetWindowHandle(), GA_ROOT), WM_CLOSE, 0, 0);
}
Json Dialog::testResult() const { return state_ ? state_->testResult : Json(); }
HWND Dialog::testPicker() const { return state_ ? state_->picker.load() : nullptr; }
int Dialog::testBlockedPopups() const { return state_ ? state_->testBlockedPopups : 0; }
void Dialog::testHelpOpener(std::function<bool(const std::wstring&)> opener) {
  if (!state_) throw Error("permission");
  state_->openHelp = std::move(opener);
}
void Dialog::testSendHelp(const Json& value, const std::string& context, const Dialog* foreign) {
  if (!state_ || !state_->browser) return;
  auto sender = foreign && foreign->state_ ? foreign->state_->browser : state_->browser;
  if (!sender) return;
  auto message = CefProcessMessage::Create("local-prerequisite");
  message->GetArgumentList()->SetString(0, context == "stale" ? "retired-dialog" : state_->nonce);
  message->GetArgumentList()->SetString(1, Json({{"id", 77}, {"action", "open-help"}, {"value", value}}).dump());
  state_->browser->GetHost()->GetClient()->OnProcessMessageReceived(
      sender, context == "no-frame" ? nullptr : sender->GetMainFrame(),
      context == "browser-process" ? PID_BROWSER : PID_RENDERER, message);
}
void Dialog::testPickerFolders(std::filesystem::path downloads, std::filesystem::path documents) {
  if (!state_ || state_->choosing) throw Error("permission");
  state_->testFolders = [downloads = std::move(downloads), documents = std::move(documents)](bool first) {
    return first ? downloads : documents;
  };
}
#endif
}  // namespace prerequisite
