#pragma once
// Chromium Embedded Framework in windowless (off-screen) mode with the GPU on:
// the page is composited into a D3D11 shared texture handed to the Presenter.
// Single-threaded message loop (CefDoMessageLoopWork per frame), so every
// callback runs on the render thread. Lessons kept from the UX-Research host:
//   * sub-processes are this same exe: CefExecuteProcess first thing in main
//   * release every CefRefPtr before CefShutdown, or it fails fast (0xC0000409)
//   * windowsx.h macros must not reach the CEF headers
#include <windows.h>
#include <imm.h>
#pragma comment(lib, "imm32.lib")  // IME composition of the app window
#include <algorithm>
#include <functional>
#include <set>
#include <string>
#include <utility>
#include <vector>

#include "include/cef_app.h"
#include "include/cef_browser.h"
#include "include/cef_client.h"
#include "include/cef_command_line.h"
#include "include/cef_image.h"
#include "include/cef_render_process_handler.h"
#include "include/cef_v8.h"
#include "presenter.h"
#include "shell_policy.h"
#include "include/cef_process_message.h"
#include "include/cef_request_handler.h"
#include "mesh_page_bridge.h"
#include "recorded_input_authority.h"
#include "delivered_input.h"
#include "recorded_input_bridge.h"
#include "prerequisite_dialog.h"

// Renderer side: puts a read-only window.__APP_HOST__ in every main frame before
// any page script runs. Built from the dictionary the browser process passes as
// CreateBrowser's extra_info (keys documented in host_info.h).
class HostRenderer : public CefRenderProcessHandler {
 public:
  void OnBrowserCreated(CefRefPtr<CefBrowser> browser, CefRefPtr<CefDictionaryValue> extra) override {
    if (prerequisite::dialogBrowserCreated(browser, extra)) return;
    if (extra) { info_ = extra->Copy(false); if (extra->HasKey("recordedInputEnabled") && extra->GetBool("recordedInputEnabled")) recordedInputBrowsers_.insert(browser->GetIdentifier()); }
  }
  void OnBrowserDestroyed(CefRefPtr<CefBrowser> browser) override {
    prerequisite::dialogBrowserDestroyed(browser);
    // Renderer-side old view destruction can follow a replacement with the same browser ID.
    // Only the exact OnContextReleased(context) retires its handler; browser-process close/loss
    // owns run retirement. Numeric renderer browser callbacks must never revoke a new context.
  }
  void OnContextCreated(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> frame, CefRefPtr<CefV8Context> context) override;
  void OnContextReleased(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> frame, CefRefPtr<CefV8Context> context) override {
    if (frame->IsMain() && input_ && input_->owns(context)) { input_->release(); input_ = nullptr; }
    if (frame->IsMain() && mesh_ && mesh_->owns(context)) { mesh_->release(); mesh_ = nullptr; }
    for (auto it = recordedInputs_.begin(); it != recordedInputs_.end();) {
      if ((*it)->owns(context)) { (*it)->release("v8-context-released"); it = recordedInputs_.erase(it); } else ++it;
    }
  }
  bool OnProcessMessageReceived(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message) override {
    if (source != PID_BROWSER || !frame || !frame->IsMain()) return false;
    if (input_ && input_->ownsFrame(frame) && input_->message(message)) return true;
    if (mesh_ && mesh_->ownsFrame(frame) && mesh_->message(message)) return true;
    for (auto it = recordedInputs_.rbegin(); it != recordedInputs_.rend(); ++it) if ((*it)->ownsFrame(frame) && (*it)->message(message)) return true;
    return false;
  }
  IMPLEMENT_REFCOUNTING(HostRenderer);

 private:
  CefRefPtr<meshpage::RendererBridge> mesh_;
  CefRefPtr<deliveredinput::Renderer> input_;
  std::vector<CefRefPtr<recordedinput::RendererBridge>> recordedInputs_;
  std::set<int> recordedInputBrowsers_;
  uint64_t recordedContextSerial_ = 0; // Process-local only; the browser assigns observation generations.
  CefRefPtr<CefDictionaryValue> info_;
};

class HostApp : public CefApp, public CefBrowserProcessHandler {
 public:
  explicit HostApp(bool gpu) : gpu_(gpu), renderer_(new HostRenderer) {}
  bool publishedContent = false;
  void OnBeforeChildProcessLaunch(CefRefPtr<CefCommandLine> command) override {
    if (publishedContent) command->AppendSwitch("app-published-content");
  }
  CefRefPtr<CefBrowserProcessHandler> GetBrowserProcessHandler() override { return this; }
  // Only called when CefSettings::external_message_pump is on (--present-next-refresh): CEF says when it has work, so the
  // main loop sleeps on the swap chain's slot and on this, and a paint is copied the moment CEF has it. Any thread.
  std::function<void(int64_t delayMs)> onScheduleWork;
  void OnScheduleMessagePumpWork(int64_t delay_ms) override { if (onScheduleWork) onScheduleWork(delay_ms); }
  CefRefPtr<CefRenderProcessHandler> GetRenderProcessHandler() override { return renderer_; }
  void OnBeforeCommandLineProcessing(const CefString&, CefRefPtr<CefCommandLine> cl) override {
    if (gpu_) {
      // Render on the discrete GPU (hybrid laptops otherwise pick the iGPU, measured: ~40 fps).
      LUID luid{};
      if (highPerformanceAdapter(&luid))
        cl->AppendSwitchWithValue("use-adapter-luid", std::to_string(luid.HighPart) + "," + std::to_string(luid.LowPart));
      cl->AppendSwitch("force_high_performance_gpu");
      cl->AppendSwitch("enable-gpu-rasterization");
      cl->AppendSwitchWithValue("use-angle", "d3d11");
    } else {
      cl->AppendSwitch("disable-gpu");
      cl->AppendSwitch("disable-gpu-compositing");
    }
    cl->AppendSwitchWithValue("autoplay-policy", "no-user-gesture-required");  // kiosk: videos start on their own
    // The app origin (https://app.local) counts as "public" to Chromium, so its WebSocket to
    // the host channel on 127.0.0.1 would need a Local Network Access permission that an
    // embedded browser can never grant: the connection is opened and dropped silently.
    if (!publishedContent && !cl->HasSwitch("app-published-content"))
      cl->AppendSwitchWithValue("disable-features",
                                "LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets,"
                                "PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,"
                                "BlockInsecurePrivateNetworkRequests");
    cl->AppendSwitch("disable-pinch");
    // A station agent may run elevated, so the app inherits an admin token. Chromium then tries
    // to "de-elevate" by relaunching itself through Explorer - which the kiosk station has
    // killed - and CefInitialize fails (the agent saw a crash loop with exit code 1).
    cl->AppendSwitch("do-not-de-elevate");
  }
  IMPLEMENT_REFCOUNTING(HostApp);

 private:
  bool gpu_;
  CefRefPtr<HostRenderer> renderer_;
};

class HostImageDownload : public CefDownloadImageCallback {
 public:
  explicit HostImageDownload(std::function<void(CefRefPtr<CefImage>)> done) : done_(std::move(done)) {}
  void OnDownloadImageFinished(const CefString&, int, CefRefPtr<CefImage> image) override {
    if (image && !image->IsEmpty()) done_(image);
  }
  IMPLEMENT_REFCOUNTING(HostImageDownload);

 private:
  std::function<void(CefRefPtr<CefImage>)> done_;
};

class HostClient : public CefClient, public CefRenderHandler, public CefLifeSpanHandler, public CefLoadHandler,
                   public CefDisplayHandler, public CefRequestHandler {
 public:
  std::function<void(HANDLE)> onSharedTexture;
  std::function<void(const void*, int, int)> onSoftwareFrame;
  std::function<void(const std::string&)> onConsole;
  std::function<void(const std::string&)> onLoadError;
  std::function<void(const std::wstring&)> onTitle;
  std::function<void(CefRefPtr<CefImage>)> onFavicon;
  std::function<void()> onShellClose;
  std::function<void(const std::string&)> onCursorStyle;
  handtimeline::Trace* handTimeline = nullptr;
  std::string handTimelineUrl;
  uint32_t handTimelineDocument = 0;
  bool fullscreen = false;
  std::shared_ptr<meshpage::BrowserBridge> meshPage;
  // Configured only by the owned managed native lane, never ordinary host/page flags.
  std::shared_ptr<recordedinput::DocumentAuthority> recordedInput;
  std::shared_ptr<deliveredinput::Browser> deliveredInput;
  std::shared_ptr<recordedinput::BrowserBridge> recordedInputLane;

  bool OnBeforeBrowse(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefRefPtr<CefRequest>, bool, bool) override {
    if (deliveredInput) deliveredInput->beforeBrowse(frame);
    if (frame && frame->IsMain() && meshPage) meshPage->retire();
    if (recordedInputLane) recordedInputLane->beforeBrowse(browser, frame);
    else if (recordedInput && browser && frame) recordedInput->beforeBrowse(browser->GetIdentifier(), frame->IsMain());
    return false;
  }
  void OnAddressChange(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, const CefString& url) override {
    if (deliveredInput) deliveredInput->address(browser, frame, url.ToString());
    if (frame && frame->IsMain() && meshPage) meshPage->address(url.ToString());
    if (recordedInputLane) recordedInputLane->address(browser, frame, url.ToString());
    else if (recordedInput && browser && frame) recordedInput->address(browser->GetIdentifier(), frame->GetIdentifier().ToString(), frame->IsMain(), url.ToString());
  }
  void OnRenderProcessTerminated(CefRefPtr<CefBrowser> browser, TerminationStatus, int, const CefString&) override {
    if (deliveredInput) deliveredInput->rendererLost();
    if (meshPage) meshPage->retire();
    if (recordedInputLane) recordedInputLane->rendererLost(browser);
    else if (recordedInput && browser) recordedInput->rendererLost(browser->GetIdentifier());
  }
  void OnLoadStart(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, TransitionType) override {
    if (frame && frame->IsMain()) { shell_.reset(); if (meshPage) meshPage->loaded(browser, frame); if (onCursorStyle) onCursorStyle("ring-dot"); }
    if (deliveredInput && browser && frame) deliveredInput->loaded(browser, frame, true);
    if (recordedInputLane) recordedInputLane->loaded(browser, frame);
    else if (recordedInput && browser && frame) recordedInput->loaded(browser->GetIdentifier(), frame->GetIdentifier().ToString(), frame->IsMain(), frame->GetURL().ToString());
  }
  bool OnProcessMessageReceived(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame,
                               CefProcessId source, CefRefPtr<CefProcessMessage> message) override {
    if (deliveredInput && deliveredInput->message(browser, frame, source, message)) return true;
    if (recordedInputLane && recordedInputLane->message(browser, frame, source, message)) return true;
    if (meshPage && meshPage->message(browser, frame, source, message)) return true;
    const std::string name = message->GetName().ToString();
    if (name != "app-shell-register" && name != "app-shell-close" && name != "app-shell-cursor" && name != "app-hand-timeline") return false;
    if (source != PID_RENDERER || !browser_ || browser->GetIdentifier() != browser_->GetIdentifier()
        || !frame || !frame->IsMain() || !browser->GetMainFrame()
        || frame->GetIdentifier() != browser->GetMainFrame()->GetIdentifier()) return true;
    const auto values = message->GetArgumentList();
    if (values->GetSize() < 2 || values->GetType(0) != VTYPE_STRING || values->GetType(1) != VTYPE_STRING) return true;
    const std::string url = values->GetString(0).ToString(), nonce = values->GetString(1).ToString();
    const std::string current = browser->GetMainFrame()->GetURL().ToString();
    if (name == "app-shell-register") {
      if (shell_.registerPage(current, url, nonce) && handTimeline && current == handTimelineUrl) ++handTimelineDocument;
      return true;
    }
    if (!shell_.accepts(current, url, nonce)) return true;
    if (name == "app-hand-timeline") {
      if (!handTimeline || !handTimeline->active() || current != handTimelineUrl || !handTimelineDocument) return true;
      if (values->GetSize() == 2) { handTimeline->buffer().markPageTailUnknown(); return true; }
      if (values->GetSize() != 8) return true;
      double n[6]{};
      for (size_t i = 0; i < 6; ++i) {
        if (values->GetType(i + 2) != VTYPE_DOUBLE) return true;
        n[i] = values->GetDouble(i + 2);
        if (!std::isfinite(n[i]) || n[i] < 0 || (i < 4 && (n[i] > UINT32_MAX || std::floor(n[i]) != n[i]))) return true;
      }
      if (n[0] < static_cast<double>(handtimeline::admit) || n[0] > static_cast<double>(handtimeline::direct) || !n[1]) return true;
      handTimeline->put({static_cast<handtimeline::Kind>(n[0]), handTimelineDocument, static_cast<uint32_t>(n[1]),
        static_cast<uint32_t>(n[2]), static_cast<uint32_t>(n[3]), n[4], n[5]});
    } else if (name == "app-shell-close") {
      if (shell_.mayClose(fullscreen, current, url, nonce) && onShellClose) onShellClose();
    } else if (values->GetSize() == 3 && values->GetType(2) == VTYPE_STRING) {
      const std::string style = values->GetString(2).ToString();
      if ((style == "system" || style == "ring" || style == "ring-dot" || style == "arrow") && onCursorStyle) onCursorStyle(style);
    }
    return true;
  }

  HostClient(int w, int h) : w_(w), h_(h) {}
  CefRefPtr<CefRenderHandler> GetRenderHandler() override { return this; }
  CefRefPtr<CefLifeSpanHandler> GetLifeSpanHandler() override { return this; }
  CefRefPtr<CefLoadHandler> GetLoadHandler() override { return this; }
  CefRefPtr<CefDisplayHandler> GetDisplayHandler() override { return this; }
  CefRefPtr<CefRequestHandler> GetRequestHandler() override { return this; }

  void GetViewRect(CefRefPtr<CefBrowser>, CefRect& rect) override { rect = CefRect(0, 0, w_, h_); }
  bool GetScreenInfo(CefRefPtr<CefBrowser>, CefScreenInfo& info) override {
    info.device_scale_factor = 1.0f;
    info.depth = 32;
    info.depth_per_component = 8;
    info.rect = CefRect(0, 0, w_, h_);
    info.available_rect = info.rect;
    return true;
  }
  void OnAcceleratedPaint(CefRefPtr<CefBrowser>, PaintElementType type, const RectList&,
                          const CefAcceleratedPaintInfo& info) override {
    if (type == PET_VIEW && onSharedTexture) onSharedTexture(info.shared_texture_handle);
  }
  void OnPaint(CefRefPtr<CefBrowser>, PaintElementType type, const RectList&, const void* buffer, int width,
               int height) override {
    if (type == PET_VIEW && onSoftwareFrame) onSoftwareFrame(buffer, width, height);
  }

  bool OnBeforePopup(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, int, const CefString&, const CefString&,
                     CefLifeSpanHandler::WindowOpenDisposition, bool, const CefPopupFeatures&, CefWindowInfo&, CefRefPtr<CefClient>&,
                     CefBrowserSettings&, CefRefPtr<CefDictionaryValue>&, bool*) override {
    return deliveredInput != nullptr || meshPage != nullptr || recordedInput != nullptr;  // Admitted surfaces cannot open another browser.
  }
  void OnAfterCreated(CefRefPtr<CefBrowser> b) override {
    browser_ = b;
    if (deliveredInput) deliveredInput->bind(b);
    if (meshPage) meshPage->bind(b);
    if (recordedInputLane) recordedInputLane->bind(b);
    else if (recordedInput) recordedInput->bind(b->GetIdentifier());
    b->GetHost()->SetFocus(deliveredInput ? focused_ : true);  // off-screen browsers only get key events while focused
  }
  void OnBeforeClose(CefRefPtr<CefBrowser> browser) override {
    if (meshPage) meshPage->retire();
    if (deliveredInput) deliveredInput->close();
    if (recordedInputLane) recordedInputLane->close(browser);
    else if (recordedInput && browser) recordedInput->close(browser->GetIdentifier());
    browser_ = nullptr;
    closed_ = true;
  }
  void OnLoadError(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> frame, ErrorCode code, const CefString& text,
                   const CefString& url) override {
    if (frame && frame->IsMain() && onLoadError)
      onLoadError("error " + std::to_string((int)code) + " " + text.ToString() + " loading " + url.ToString());
  }
  void OnTitleChange(CefRefPtr<CefBrowser>, const CefString& title) override {
    if (onTitle) onTitle(title.ToWString());
  }
  void OnFaviconURLChange(CefRefPtr<CefBrowser> browser, const std::vector<CefString>& iconUrls) override {
    if (!onFavicon || iconUrls.empty()) return;
    auto done = onFavicon;
    browser->GetHost()->DownloadImage(iconUrls.front(), true, 256, false, new HostImageDownload(std::move(done)));
  }
  bool OnConsoleMessage(CefRefPtr<CefBrowser>, cef_log_severity_t, const CefString& message, const CefString& source,
                        int line) override {
    if (onConsole) onConsole(message.ToString() + "  (" + source.ToString() + ":" + std::to_string(line) + ")");
    return true;
  }

  CefRefPtr<CefBrowser> browser() const { return browser_; }
  bool closed() const { return closed_; }
  /** New page size (side by side <-> mono); Chromium re-lays out and paints at the new size. */
  void resize(int w, int h) {
    w_ = w;
    h_ = h;
    if (browser_) browser_->GetHost()->WasResized();
  }
  /** Current app-surface view size (DIP; device scale is 1 in this windowless host). */
  bool viewSize(int& w, int& h) const { w = w_; h = h_; return browser_ && w_ > 0 && h_ > 0; }
  /** Absolute page-pixel mouse input from the app window: move, left/middle/right buttons and wheel. */
  void mouse(const nativeinput::MouseInput& in) {
    if (!browser_) return;
    static_assert(nativeinput::kShift == unsigned(EVENTFLAG_SHIFT_DOWN) && nativeinput::kControl == unsigned(EVENTFLAG_CONTROL_DOWN) &&
                  nativeinput::kAlt == unsigned(EVENTFLAG_ALT_DOWN) && nativeinput::kLeftButton == unsigned(EVENTFLAG_LEFT_MOUSE_BUTTON) &&
                  nativeinput::kMiddleButton == unsigned(EVENTFLAG_MIDDLE_MOUSE_BUTTON) && nativeinput::kRightButton == unsigned(EVENTFLAG_RIGHT_MOUSE_BUTTON));
    CefMouseEvent e;
    e.x = in.x;
    e.y = in.y;
    e.modifiers = in.flags;
    const auto button = in.button == nativeinput::kRight ? MBT_RIGHT : in.button == nativeinput::kMiddle ? MBT_MIDDLE : MBT_LEFT;
    switch (in.action) {
      case nativeinput::MouseAction::Down:
      case nativeinput::MouseAction::Up:
        browser_->GetHost()->SendMouseClickEvent(e, button, in.action == nativeinput::MouseAction::Up, 1);
        if (deliveredInput) deliveredInput->mouseTransitionSent();
        break;
      case nativeinput::MouseAction::Wheel: browser_->GetHost()->SendMouseWheelEvent(e, in.wheelX, in.wheelY); break;
      default: browser_->GetHost()->SendMouseMoveEvent(e, false);
    }
  }
  /** IME composition in progress: the page shows it as an uncommitted composition. */
  void imeCompose(const std::wstring& text, int cursor) {
    if (!browser_) return;
    CefCompositionUnderline line;
    line.range = CefRange(0, static_cast<uint32_t>(text.size()));
    line.style = CEF_CUS_SOLID;
    const auto at = static_cast<uint32_t>(cursor < 0 ? text.size() : (std::min)(static_cast<size_t>(cursor), text.size()));
    // Same private lane as the end, sent first: lets the observer tell a stale end from one overtaking its DOM start.
    if (!composing_ && deliveredInput) deliveredInput->compositionStarted();
    browser_->GetHost()->ImeSetComposition(text, {line}, CefRange::InvalidRange(), CefRange(at, at));
    composing_ = true;
  }
  void imeCommit(const std::wstring& text) {
    if (!browser_) return;
    browser_->GetHost()->ImeCommitText(text, CefRange::InvalidRange(), 0);
    // Only the native lane knows a composition really ended; the page's compositionend is untrusted.
    if (composing_ && deliveredInput) deliveredInput->compositionEnded(text);
    composing_ = false;
  }
  void imeCancel() {
    if (browser_ && composing_) {
      browser_->GetHost()->ImeCancelComposition();
      if (deliveredInput) deliveredInput->compositionEnded(L"");
    }
    composing_ = false;
  }
  /** The app window lost mouse capture: CEF hears it, and observation gets an explicit boundary (no invented up). */
  void captureLost() {
    if (browser_) browser_->GetHost()->SendCaptureLostEvent();
    if (deliveredInput) deliveredInput->captureLost();
  }
  /** Win32 IME messages of the app window; true when consumed (no default composition UI or IME chars). */
  bool ime(HWND window, UINT msg, LPARAM l) {
    if (!browser_) return false;
    if (msg == WM_IME_STARTCOMPOSITION) return true;
    if (msg == WM_IME_ENDCOMPOSITION) { imeCancel(); return true; }
    if (msg != WM_IME_COMPOSITION) return false;
    HIMC context = ImmGetContext(window);
    if (!context) return false;
    const auto read = [&](DWORD index) {
      const LONG bytes = ImmGetCompositionStringW(context, index, nullptr, 0);
      std::wstring text(bytes > 0 ? static_cast<size_t>(bytes) / sizeof(wchar_t) : 0, L'\0');
      if (bytes > 0) ImmGetCompositionStringW(context, index, text.data(), bytes);
      return text;
    };
    if (l & GCS_RESULTSTR) imeCommit(read(GCS_RESULTSTR));
    if (l & GCS_COMPSTR) {
      const auto text = read(GCS_COMPSTR);
      const int cursor = (l & GCS_CURSORPOS) ? LOWORD(ImmGetCompositionStringW(context, GCS_CURSORPOS, nullptr, 0)) : -1;
      if (text.empty()) imeCancel(); else imeCompose(text, cursor);
    }
    ImmReleaseContext(window, context);
    return true;
  }
  void focus(bool focused) {
    focused_ = focused;
    if (deliveredInput) deliveredInput->focus(focused);
    if (browser_) browser_->GetHost()->SetFocus(focused);
  }
  void close() {
    if (browser_) browser_->GetHost()->CloseBrowser(true);
  }
  /** Forwards a Win32 keyboard message to the page (as cefclient's OSR window does). */
  void key(UINT msg, WPARAM w, LPARAM l) {
    if (!browser_) return;
    CefKeyEvent e;
    e.windows_key_code = (int)w;
    // Native key code is the scan code (with its extended prefix), not packed message flags.
    e.native_key_code = int((l >> 16) & 0xff) | ((l & (1LL << 24)) ? 0xe000 : 0);
    e.is_system_key = msg == WM_SYSCHAR || msg == WM_SYSKEYDOWN || msg == WM_SYSKEYUP;
    e.type = (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN) ? KEYEVENT_RAWKEYDOWN
           : (msg == WM_KEYUP || msg == WM_SYSKEYUP)     ? KEYEVENT_KEYUP
                                                          : KEYEVENT_CHAR;
    int mods = 0;
    if ((msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN) && (l & (1LL << 30))) mods |= EVENTFLAG_IS_REPEAT;
    if (GetKeyState(VK_SHIFT) & 0x8000) mods |= EVENTFLAG_SHIFT_DOWN;
    if (GetKeyState(VK_CONTROL) & 0x8000) mods |= EVENTFLAG_CONTROL_DOWN;
    if (GetKeyState(VK_MENU) & 0x8000) mods |= EVENTFLAG_ALT_DOWN;
    e.modifiers = mods;
    browser_->GetHost()->SendKeyEvent(e);
  }
  IMPLEMENT_REFCOUNTING(HostClient);

 private:
  int w_, h_;
  CefRefPtr<CefBrowser> browser_;
  bool closed_ = false, focused_ = true, composing_ = false;
  PageShell shell_;
};
