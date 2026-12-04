#pragma once
#include <atomic>
#include <functional>
#include <memory>
#include <vector>
#include <map>
#include "include/cef_browser.h"
#include "include/cef_process_message.h"
#include "include/cef_v8.h"
#include "mesh_admission.h"

namespace meshpage {
std::string randomCredential();
struct Reply {
  int status = 503;
  std::string state, statusText;
  std::vector<char> body;
};
// Browser-process adapter. All entrypoints except the injected exchange execute
// on CEF's UI thread. Processing and final owned cleanup use one worker.
class BrowserBridge {
 public:
  using Current = std::shared_ptr<std::atomic<bool>>;
  using Exchange = std::function<Reply(const std::string&, const nlohmann::json&, Current)>;
  BrowserBridge(Policy policy, Exchange exchange, std::function<void()> drain, std::function<Reply(const nlohmann::json&, Current)> channel = {});
  ~BrowserBridge();
  void bind(CefRefPtr<CefBrowser> browser);
  void loaded(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame);
  void retire();
  void address(const std::string& url);
  bool message(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message);
 private:
  struct Impl;
  std::shared_ptr<Impl> p;
};
// One native handler per top-frame V8 context; credentials never become JS data.
class RendererBridge : public CefV8Handler {
 public:
  RendererBridge(CefRefPtr<CefFrame> frame, CefRefPtr<CefV8Context> context);
  bool owns(CefRefPtr<CefV8Context> context) const { return context_ && context && context_->IsSame(context); }
  bool ownsFrame(CefRefPtr<CefFrame> frame) const { return frame_ && frame && frame_->GetIdentifier() == frame->GetIdentifier() && frame_->GetBrowser()->GetIdentifier() == frame->GetBrowser()->GetIdentifier(); }
  void registerPage();
  void release();
  bool message(CefRefPtr<CefProcessMessage> message);
  bool Execute(const CefString&, CefRefPtr<CefV8Value>, const CefV8ValueList&, CefRefPtr<CefV8Value>&, CefString&) override;
  IMPLEMENT_REFCOUNTING(RendererBridge);
 private:
  void send(int sequence);
  CefRefPtr<CefFrame> frame_;
  CefRefPtr<CefV8Context> context_;
  struct Pending { CefRefPtr<CefV8Value> callback; std::string route, body; };
  std::map<int, Pending> pending_;
  std::string url_, nonce_, token_, epoch_;
  int sequence_ = 0;
  bool released_ = false, retired_ = false;
};
}  // namespace meshpage
