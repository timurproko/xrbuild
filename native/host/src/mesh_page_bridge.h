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
struct Reply { int status = 503; std::string state, statusText; std::vector<char> body; };
class BrowserBridge {
 public:
  using Current = std::shared_ptr<std::atomic<bool>>;
  using Exchange = std::function<Reply(const std::string&, const nlohmann::json&, Current)>;
  BrowserBridge(Policy, Exchange, std::function<void()> drain, std::function<Reply(const nlohmann::json&, Current)> channel = {});
  ~BrowserBridge();
  void bind(CefRefPtr<CefBrowser>);
  void loaded(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>);
  void retire();
  void address(const std::string&);
  bool message(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, CefProcessId, CefRefPtr<CefProcessMessage>);
 private:
  struct Impl;
  std::shared_ptr<Impl> p;
};
// One native context with separate channel and mesh authorities. Skeleton
// authority survives same-document URL changes; mesh authority does not.
class RendererBridge : public CefV8Handler {
 public:
  RendererBridge(CefRefPtr<CefFrame>, CefRefPtr<CefV8Context>, bool meshEligible);
  ~RendererBridge() override;
  bool owns(CefRefPtr<CefV8Context> context) const { return context_ && context && context_->IsSame(context); }
  bool ownsFrame(CefRefPtr<CefFrame> frame) const { return frame_ && frame && frame_->GetIdentifier() == frame->GetIdentifier() && frame_->GetBrowser()->GetIdentifier() == frame->GetBrowser()->GetIdentifier(); }
  void registerPage();
  void release();
  bool message(CefRefPtr<CefProcessMessage>);
  bool Execute(const CefString&, CefRefPtr<CefV8Value>, const CefV8ValueList&, CefRefPtr<CefV8Value>&, CefString&) override;
  IMPLEMENT_REFCOUNTING(RendererBridge);
 private:
  bool active(bool mesh) const;
  void send(int);
  void seed();
  void finish(int, const Reply&);
  void meshRetired();
  void pushReply(const Reply&);
  struct Reader;
  std::shared_ptr<Reader> reader_;
  CefRefPtr<CefFrame> frame_;
  CefRefPtr<CefV8Context> context_;
  struct Pending { CefRefPtr<CefV8Value> callback; std::string route, body, epoch; };
  std::map<int, Pending> pending_;
  std::map<int, CefRefPtr<CefV8Value>> listeners_;
  std::string url_, nonce_, token_, channelToken_, epoch_;
  int sequence_ = 0, listener_ = 0;
  bool released_ = false, retired_ = false;
};
}  // namespace meshpage
