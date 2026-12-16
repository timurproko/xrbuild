// window.__APP_HOST__: what the page needs synchronously at start-up.
//
//   {
//     version: 1,
//     stereo: true,                       // false on a mono display (desktop) and in the 2D view
//     display: { widthM, heightM, tiltRad, pixelsW, pixelsH },
//     eye: { width, height },             // per-eye render size in CSS px (page is 2*width wide when stereo)
//     channel: { url },                   // ws://127.0.0.1:<port>/?token=<token>
//     platform: { name, params: {} },     // station runtime ("" standalone); params arrive on the channel (kPlatform)
//     hostNow(): number                   // host clock (QPC) in ms, the clock of every channel timestamp
//   }
//
// Built in the browser process as a CefDictionaryValue (CreateBrowser extra_info)
// and turned into read-only V8 objects in the renderer.
#include "cef_client.h"
#include "page_channel_compat.h"
#include "host_channel.h"
#include <atomic>

namespace {

class HostNowHandler : public CefV8Handler {
 public:
  bool Execute(const CefString&, CefRefPtr<CefV8Value>, const CefV8ValueList&, CefRefPtr<CefV8Value>& retval,
               CefString&) override {
    retval = CefV8Value::CreateDouble(channel::hostTimeMs());
    return true;
  }
  IMPLEMENT_REFCOUNTING(HostNowHandler);
};

class ShellHandler : public CefV8Handler {
 public:
  ShellHandler(CefRefPtr<CefFrame> frame, std::string url, std::string nonce, double timelineDeadline)
      : frame_(frame), url_(std::move(url)), nonce_(std::move(nonce)), timelineDeadline_(timelineDeadline) {}
  void send(const std::string& name, const std::string& style = "") {
    auto message = CefProcessMessage::Create(name);
    auto args = message->GetArgumentList();
    args->SetString(0, url_); args->SetString(1, nonce_);
    if (!style.empty()) args->SetString(2, style);
    frame_->SendProcessMessage(PID_BROWSER, message);
  }
  bool Execute(const CefString& name, CefRefPtr<CefV8Value>, const CefV8ValueList& args,
               CefRefPtr<CefV8Value>& retval, CefString&) override {
    if (name == "requestClose") send("app-shell-close");
    else if (name == "setCursorStyle" && args.size() == 1 && args[0]->IsString())
      send("app-shell-cursor", args[0]->GetStringValue().ToString());
    else if (name == "handTimeline" && timelineDeadline_ > 0) timeline(args);
    retval = CefV8Value::CreateUndefined();
    return true;
  }
  IMPLEMENT_REFCOUNTING(ShellHandler);
 private:
  CefRefPtr<CefFrame> frame_;
  std::string url_, nonce_;
  double timelineDeadline_;
  uint32_t sent_ = 0;
  void timeline(const CefV8ValueList& values) {
    constexpr uint32_t maxRecords = 32768;
    if (values.size() != 6 || sent_ > maxRecords || channel::hostTimeMs() >= timelineDeadline_) return;
    // Only numeric fields enter IPC. Cap even a page that calls the bridge directly.
    double n[6]{};
    for (size_t i = 0; i < values.size(); ++i) {
      if (!(values[i]->IsInt() || values[i]->IsUInt() || values[i]->IsDouble())) return;
      n[i] = values[i]->GetDoubleValue();
      if (!std::isfinite(n[i]) || n[i] < 0 || (i < 4 && (n[i] > UINT32_MAX || std::floor(n[i]) != n[i]))) return;
    }
    auto message = CefProcessMessage::Create("app-hand-timeline");
    auto args = message->GetArgumentList();
    args->SetString(0, url_); args->SetString(1, nonce_);
    if (sent_++ < maxRecords) {
      for (size_t i = 0; i < values.size(); ++i) args->SetDouble(i + 2, n[i]);
    }
    frame_->SendProcessMessage(PID_BROWSER, message);
  }
};

constexpr auto kFrozen = static_cast<cef_v8_propertyattribute_t>(V8_PROPERTY_ATTRIBUTE_READONLY | V8_PROPERTY_ATTRIBUTE_DONTDELETE);

CefRefPtr<CefV8Value> toV8(CefRefPtr<CefDictionaryValue> dict) {
  CefRefPtr<CefV8Value> obj = CefV8Value::CreateObject(nullptr, nullptr);
  CefDictionaryValue::KeyList keys;
  dict->GetKeys(keys);
  for (const CefString& k : keys) {
    CefRefPtr<CefV8Value> v;
    switch (dict->GetType(k)) {
      case VTYPE_BOOL: v = CefV8Value::CreateBool(dict->GetBool(k)); break;
      case VTYPE_INT: v = CefV8Value::CreateInt(dict->GetInt(k)); break;
      case VTYPE_DOUBLE: v = CefV8Value::CreateDouble(dict->GetDouble(k)); break;
      case VTYPE_STRING: v = CefV8Value::CreateString(dict->GetString(k)); break;
      case VTYPE_DICTIONARY: v = toV8(dict->GetDictionary(k)); break;
      default: continue;
    }
    obj->SetValue(k, v, kFrozen);
  }
  return obj;
}

}  // namespace

void HostRenderer::OnContextCreated(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefRefPtr<CefV8Context> context) {
  if (prerequisite::dialogContextCreated(browser, frame, context)) return;
  if (!info_ || !frame->IsMain()) return;
  auto pageInfo = info_->Copy(false);
  if (info_->HasKey("deliveredInputRun")) {
    if (input_) input_->release();
    input_ = new deliveredinput::Renderer(frame, context, info_->GetString("deliveredInputRun").ToString(), "");
    if (!input_->install()) { input_->release(); input_ = nullptr; }
  }
  pageInfo->Remove("deliveredInputRun");
  if (pageInfo->HasKey("meshOwnerUrl") && pageInfo->GetString("meshOwnerUrl") != frame->GetURL()) pageInfo->Remove("handMeshRuntimeJson");
  pageInfo->Remove("meshOwnerUrl");
  const bool publishedMesh = pageInfo->HasKey("meshPublishedUrl") && pageInfo->GetString("meshPublishedUrl") == frame->GetURL();
  const bool publishedChannel = pageInfo->HasKey("meshPublishedUrl");
  if (publishedChannel) pageInfo->Remove("channel");
  pageInfo->Remove("meshPublishedUrl");
  pageInfo->Remove("recordedInputEnabled");
  const double timelineDeadline = pageInfo->HasKey("handTimelineUrl") && pageInfo->GetString("handTimelineUrl") == frame->GetURL() ? pageInfo->GetDouble("handTimelineDeadline") : 0;
  pageInfo->Remove("handTimelineUrl");
  pageInfo->Remove("handTimelineDeadline");
  CefRefPtr<CefV8Value> host = toV8(pageInfo);
  if (recordedInputBrowsers_.contains(browser->GetIdentifier())) {
    try {
      if (recordedInputs_.size() >= 2) { recordedInputs_.front()->release("context-limit"); recordedInputs_.erase(recordedInputs_.begin()); }
      CefRefPtr<recordedinput::RendererBridge> input = new recordedinput::RendererBridge(frame, context, ++recordedContextSerial_);
      recordedInputs_.push_back(input);
      host->SetValue("recordedInputListen", CefV8Value::CreateFunction("recordedInputListen", input), kFrozen);
      host->SetValue("recordedInputSend", CefV8Value::CreateFunction("recordedInputSend", input), kFrozen);
      input->registerPage();
      input->installGuard(); // before any app script: trusted input observation and cleanup suppression
    } catch (...) { /* No nonce/context bridge means no eligible consumer, never a fallback grant. */ }
  }
  if (publishedChannel) {
    // A replacement context may arrive before the old release callback. Join
    // its native reader while this renderer still owns the old handler.
    if (mesh_) mesh_->release();
    mesh_ = new meshpage::RendererBridge(frame, context, publishedMesh);
    if (publishedMesh) {
      host->SetValue("meshRequest", CefV8Value::CreateFunction("meshRequest", mesh_), kFrozen);
      host->SetValue("meshActive", CefV8Value::CreateFunction("meshActive", mesh_), kFrozen);
    }
    host->SetValue("channelRequest", CefV8Value::CreateFunction("channelRequest", mesh_), kFrozen);
    host->SetValue("channelActive", CefV8Value::CreateFunction("channelActive", mesh_), kFrozen);
    host->SetValue("channelListen", CefV8Value::CreateFunction("channelListen", mesh_), kFrozen);
    host->SetValue("channelUnlisten", CefV8Value::CreateFunction("channelUnlisten", mesh_), kFrozen);
    auto channel = CefV8Value::CreateObject(nullptr, nullptr);
    channel->SetValue("url", CefV8Value::CreateString(kPageChannelAddress), kFrozen);
    host->SetValue("channel", channel, kFrozen);
    mesh_->registerPage();
  }
  host->SetValue("hostNow", CefV8Value::CreateFunction("hostNow", new HostNowHandler), kFrozen);
  static std::atomic<unsigned long long> sequence{0};
  CefRefPtr<ShellHandler> shell = new ShellHandler(frame, frame->GetURL().ToString(),
      std::to_string(channel::hostTimeMs()) + "-" + std::to_string(++sequence), timelineDeadline);
  shell->send("app-shell-register");
  if (timelineDeadline > 0) {
    host->SetValue("handTimelineDeadline", CefV8Value::CreateDouble(timelineDeadline), kFrozen);
    host->SetValue("handTimeline", CefV8Value::CreateFunction("handTimeline", shell), kFrozen);
  }
  host->SetValue("requestClose", CefV8Value::CreateFunction("requestClose", shell), kFrozen);
  host->SetValue("setCursorStyle", CefV8Value::CreateFunction("setCursorStyle", shell), kFrozen);
  context->GetGlobal()->SetValue("__APP_HOST__", host, kFrozen);
  if (publishedChannel) {
    CefRefPtr<CefV8Value> result; CefRefPtr<CefV8Exception> error;
    context->Eval(kPageChannelCompat, frame->GetURL(), 0, result, error);
  }
  // Escape belongs to SDK return navigation only. No automatic session-close fallback.
}
