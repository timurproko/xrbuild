#pragma once
// Managed-document observation plus applied Pause/Resume receipts. No capture files or replay.
#include "host_channel.h"
#include "recorded_input_authority.h"
#include "include/cef_browser.h"
#include "include/cef_process_message.h"
#include "include/cef_v8.h"
#include <nlohmann/json.hpp>
#include <deque>
#include <functional>
#include <optional>
#include <memory>
#include <mutex>

namespace deliveredinput {
using Json = nlohmann::json;
Json environment();
class Browser : public std::enable_shared_from_this<Browser> {
 public:
  explicit Browser(Json bootstrap);
  ~Browser();
  bool start();
  Json receipt() const;
  void bind(CefRefPtr<CefBrowser>);
  // committed: CEF's OnLoadStart (a new document committed), not the document's own hello.
  void loaded(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, bool committed = false);
  void address(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, const std::string&);
  // A main-frame navigation began. It may never commit (download, 204, cancelled) or stay in this document
  // (fragment, history state): observation retires, but the document's hook keeps serving Pause until a commit.
  void beforeBrowse(CefRefPtr<CefFrame>);
  // Observation only: the hooked document, if any, still applies Pause/Resume.
  void retire();
  // The document itself is gone (renderer loss, close): observation and control both end.
  void rendererLost() { end("document-retired"); }
  void close() { end("document-retired"); if (browser_) authority_.close(browser_->GetIdentifier()); browser_ = nullptr; }
  void focus(bool);
  // Private native lifecycle evidence for the observer: never page-dispatchable.
  void compositionStarted();
  void compositionEnded(const std::wstring& text);
  void captureLost();
  // A button transition the native client sent to the page (capture-loss ordering evidence).
  void mouseTransitionSent() { ++sentTransitions_; }
  bool message(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, CefProcessId, CefRefPtr<CefProcessMessage>);
  // Applied Pause/Resume (UI thread). The document's private frame hook applies the edge; only its own report is a
  // receipt. Commands and queries must carry the panel's authority (derived from the bootstrap token the page never
  // sees); anything else is dropped without a reply. Results go to onControl for the requesting connection only.
  using Requester = std::weak_ptr<void>;
  void setAppliedPause(const Json& command, const Requester& from = {});
  void appliedPauseStatus(const Json& query, const Requester& from = {});
  std::function<void(const Json&, const Requester&)> onControl;
 private:
  struct Applied { bool paused = false; uint64_t revision = 0; std::string commandId; };
  void refuse(const Json& command, const char* reason, bool inBand, const Requester& to);
  void reply(Json, const Requester& to);
  bool authorized(Json& value) const;
  Json appliedJson() const;
  bool append(Json, bool control = false);
  std::vector<uint8_t> next();
  void grant();
  void fault(const char*);
  // Observation is live for the current grant (not merely a hooked document).
  bool observing() const { return authority_.current() && frame_ && !binding_.empty(); }
  // Control-lane end: only a replaced, released or lost document. Never a URL change of the same document.
  void unhook(const char* reason);
  void end(const char* reason) { authority_.retire(); unhook(reason); }
  Json boot_;
  channel::Server socket_;
  recordedinput::DocumentAuthority authority_;
  CefRefPtr<CefBrowser> browser_;
  CefRefPtr<CefFrame> frame_;
  std::string binding_, document_, source_, queueDocument_;
  std::mutex mutex_;
  std::deque<std::string> data_, controls_;
  size_t bytes_ = 0;
  uint32_t wire_ = 0;
  uint64_t ipc_ = 0, sequence_ = 0;
  bool focused_ = false, registered_ = false;
  // The document's hook registered with this run's applied state: it accepts edges even after observation faulted or
  // retired. Its liveness follows the document (binding_, hookNonce_, hookFrame_), never the grant's route URL.
  bool hooked_ = false;
  std::string hookNonce_, hookFrame_;
  // A main-frame navigation began after the hooked document adopted its binding: its commit replaces that document.
  bool navigating_ = false;
  // Focus as the document itself declared it in sequence (focus boundaries). Native blur and in-flight input race
  // across separate IPC channels; ordering against the serialized boundary is exact, wall-clock comparison is not.
  bool documentFocused_ = false;
  // Capture loss travels on a different IPC channel than mouse input. The renderer observer orders it: native sends
  // the count of button transitions sent to this document before the loss, and the observer publishes the cancel only
  // after dispatching that many. Past the 250 ms deadline the observer faults (capture-order-lost), never cancels early.
  uint64_t sentTransitions_ = 0, grantTransitions_ = 0, lossSerial_ = 0;
  std::deque<uint64_t> losses_;
  void captureDeadline(uint64_t serial);
  std::atomic<int> fault_{0};
  bool terminalSent_ = false;
  Applied applied_;
  std::optional<Json> command_;     // the one edge sent to the document and not yet applied
  Requester commandFrom_;           // the connection that sent command_: its results go there only
  std::string pauseAuthority_;      // hex SHA-256 of the applied-Pause label and the bootstrap token
  uint64_t controlSequence_ = 0;    // sequence of the in-band applied record of command_, 0 when none yet
  std::deque<std::pair<std::string, Json>> receipts_;  // commandId -> {command, receipt}; bounded
};
class Renderer : public CefV8Handler {
 public:
  Renderer(CefRefPtr<CefFrame>, CefRefPtr<CefV8Context>, std::string run, std::string kinds);
  bool install();
  bool owns(CefRefPtr<CefV8Context> context) const { return context_ && context && context_->IsSame(context); }
  bool ownsFrame(CefRefPtr<CefFrame> frame) const { return frame_ && frame && frame_->GetIdentifier() == frame->GetIdentifier(); }
  bool message(CefRefPtr<CefProcessMessage>);
  void release();
  bool Execute(const CefString&, CefRefPtr<CefV8Value>, const CefV8ValueList&, CefRefPtr<CefV8Value>&, CefString&) override;
  IMPLEMENT_REFCOUNTING(Renderer);
 private:
  CefRefPtr<CefV8Value> invoke(const char*, const CefV8ValueList&);
  void send(const std::string&);
  CefRefPtr<CefFrame> frame_;
  CefRefPtr<CefV8Context> context_;
  CefRefPtr<CefV8Value> observer_;
  std::string run_, binding_, nonce_, document_, kinds_;
  std::deque<std::pair<uint64_t,size_t>> pending_;
  size_t pendingBytes_ = 0;
  uint64_t ipc_ = 0;
  bool released_ = false, failed_ = false;
};
} // namespace deliveredinput
