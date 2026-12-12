#pragma once
#include "recorded_input_session.h"
#include "recorded_input_authority.h"
#include "recorded_mouse.h"
#include "recorded_keyboard.h"
#include "include/cef_browser.h"
#include "include/cef_process_message.h"
#include "include/cef_v8.h"

namespace recordedinput {
class BrowserBridge {
 public:
  // Modes come from compiled native kind backends, never JS/launch flags. Empty means unavailable.
  // `mouseView` reports the current app-surface view size; empty means no native mouse sink.
  // `keyboardFocus` reports the live app-window focus (restored at keyboard release); empty means no native keyboard sink.
  static std::shared_ptr<BrowserBridge> create(Json bootstrap, std::function<Json()> modes = {}, std::function<bool(int&, int&)> mouseView = {},
    std::function<bool()> keyboardFocus = {});
  ~BrowserBridge();
  std::shared_ptr<DocumentAuthority> authority() const;
  std::string url() const;
  void bind(CefRefPtr<CefBrowser>);
  void loaded(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>);
  void beforeBrowse(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>);
  void address(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, const std::string&);
  void rendererLost(CefRefPtr<CefBrowser>);
  void close(CefRefPtr<CefBrowser> browser = nullptr);
  bool message(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, CefProcessId, CefRefPtr<CefProcessMessage>);
  /** Live presenter mouse: false while replay owns the pointer (state is still tracked). */
  bool liveMouse(const mouse::LiveInput& input);
  /**
   * App-scoped focus loss (`windowFocus`) or mouse capture loss: cancels replay-owned state of every affected gated kind
   * immediately, outside rendering. Window focus loss also ends live keyboard tracking (the ups go elsewhere).
   */
  void inputFocusLost(bool windowFocus = true);
  /** Live presenter key / IME: false while replay owns the keyboard (state is still tracked). Escape stays live. */
  bool liveKey(const keyboard::LiveKey& input);
  bool liveIme(keyboard::LiveIme input);
  /** While leased, CEF logical page focus belongs to replay: live window focus changes must not toggle it. */
  bool keyboardOwnsFocus() const;
  /** Test seam: the native takeover confirmation deadline (production keeps 5000 ms; fixtures shorten it to reach it first). */
  void setTakeoverDeadline(int64_t ms);
 private:
  struct Impl;
  explicit BrowserBridge(std::shared_ptr<Impl> p) : p_(std::move(p)) {}
  std::shared_ptr<Impl> p_;
};
class RendererBridge : public CefV8Handler {
 public:
  RendererBridge(CefRefPtr<CefFrame>, CefRefPtr<CefV8Context>, uint64_t serial);
  ~RendererBridge() override;
  bool owns(CefRefPtr<CefV8Context>) const;
  bool ownsBrowser(int) const;
  bool ownsFrame(CefRefPtr<CefFrame>) const;
  void registerPage();
  /** Private pre-app document guard; held only in a closure, never published on the page. */
  void installGuard();
  void release(const char* reason = "context-released");
  bool message(CefRefPtr<CefProcessMessage>);
  bool Execute(const CefString&, CefRefPtr<CefV8Value>, const CefV8ValueList&, CefRefPtr<CefV8Value>&, CefString&) override;
  IMPLEMENT_REFCOUNTING(RendererBridge);
 private:
  void send(const std::string&, const std::string& payload = "");
  void deliver(const std::string&);
  CefRefPtr<CefFrame> frame_;
  CefRefPtr<CefV8Context> context_;
  CefRefPtr<CefV8Value> listener_, guardArm_;
  std::string key_, url_, pendingBind_;
  uint64_t serial_; // Renderer-local incarnation fence, never a run-wide observation generation.
  int browserId_;
  std::string frameId_;
  std::set<uint64_t> pending_;
  bool released_ = false, bound_ = false, readySent_ = false, supportPending_ = false, resyncAllowed_ = false, faultSent_ = false;
  bool slots_[2][2] = {}; // per managed kind: one data and one reserved cancellation association
};
} // namespace recordedinput
