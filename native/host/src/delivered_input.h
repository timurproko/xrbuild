#pragma once
// Read-only managed-document observation. No capture files, replay or applied-control grant.
#include "host_channel.h"
#include "recorded_input_authority.h"
#include "include/cef_browser.h"
#include "include/cef_process_message.h"
#include "include/cef_v8.h"
#include <nlohmann/json.hpp>
#include <deque>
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
  void loaded(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>);
  void address(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, const std::string&);
  void retire();
  void close() { retire(); if (browser_) authority_.close(browser_->GetIdentifier()); browser_ = nullptr; }
  void focus(bool);
  // Private native lifecycle evidence for the observer: never page-dispatchable.
  void compositionStarted();
  void compositionEnded(const std::wstring& text);
  void captureLost();
  // A button transition the native client sent to the page (capture-loss ordering evidence).
  void mouseTransitionSent() { ++sentTransitions_; }
  bool message(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, CefProcessId, CefRefPtr<CefProcessMessage>);
 private:
  bool append(Json, bool control = false);
  std::vector<uint8_t> next();
  void grant();
  void fault(const char*);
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
  void invoke(const char*, const CefV8ValueList&);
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
