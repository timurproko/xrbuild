#include <windows.h>
#include <bcrypt.h>
#include <condition_variable>
#include <mutex>
#include <thread>
#include "include/cef_task.h"
#include "mesh_page_bridge.h"
#include "mesh_control.h"
#include "host_channel.h"

namespace meshpage {
std::string randomCredential() {
  unsigned char bytes[32];
  if (BCryptGenRandom(nullptr, bytes, sizeof(bytes), BCRYPT_USE_SYSTEM_PREFERRED_RNG)) throw std::runtime_error("Mesh credential unavailable");
  const char* hex = "0123456789abcdef"; std::string result;
  for (auto b : bytes) { result += hex[b >> 4]; result += hex[b & 15]; } return result;
}
namespace {
class Task : public CefTask {
 public:
  explicit Task(std::function<void()> fn) : fn_(std::move(fn)) {}
  void Execute() override { fn_(); }
  IMPLEMENT_REFCOUNTING(Task);
 private: std::function<void()> fn_;
};
std::string frameId(CefRefPtr<CefFrame> frame) { return frame ? frame->GetIdentifier().ToString() : ""; }
void respond(CefRefPtr<CefFrame> frame, const std::string& nonce, int sequence, const Reply& result) {
  auto response = CefProcessMessage::Create("app-mesh-response"); auto v = response->GetArgumentList();
  v->SetString(0, nonce); v->SetInt(1, sequence); v->SetInt(2, result.status); v->SetString(3, result.state); v->SetString(4, result.statusText);
  if (!result.body.empty()) v->SetBinary(5, CefBinaryValue::Create(result.body.data(), result.body.size()));
  frame->SendProcessMessage(PID_RENDERER, response);
}
bool owner(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame) {
  return browser && frame && frame->IsMain() && browser->GetMainFrame() && frameId(frame) == frameId(browser->GetMainFrame());
}
}
struct BrowserBridge::Impl : std::enable_shared_from_this<Impl> {
  Admission admission;
  Exchange exchange;
  std::function<void()> drain;
  std::function<Reply(const nlohmann::json&, Current)> channel;
  Current current = std::make_shared<std::atomic<bool>>(false);
  std::mutex mutex;
  std::condition_variable cv;
  std::function<void()> work;
  bool stopping = false, draining = false, busy = false;
  std::thread worker;
  CefRefPtr<CefFrame> admittedFrame;
  std::string admittedNonce;
  Impl(Policy policy, Exchange fn, std::function<void()> stop) : admission(std::move(policy)), exchange(std::move(fn)), drain(std::move(stop)) {}
  void loop() {
    for (;;) {
      std::unique_lock lock(mutex); cv.wait(lock, [&] { return stopping || draining || work; });
      if (draining || stopping) {
        draining = false; lock.unlock(); if (drain) drain(); lock.lock();
        if (stopping) return;
      }
      if (!work) continue;
      auto fn = std::move(work); work = {}; lock.unlock(); fn(); lock.lock(); if (!work) busy = false;
    }
  }
  void retire() {
    if (admittedFrame) {
      auto message = CefProcessMessage::Create("app-mesh-revoke"); message->GetArgumentList()->SetString(0, admittedNonce);
      admittedFrame->SendProcessMessage(PID_RENDERER, message); admittedFrame = nullptr; admittedNonce.clear();
    }
    *current = false; admission.retire();
    std::lock_guard lock(mutex); work = {}; busy = false; draining = true; cv.notify_all();
  }
};
BrowserBridge::BrowserBridge(Policy policy, Exchange fn, std::function<void()> drain, std::function<Reply(const nlohmann::json&, Current)> channel) : p(std::make_shared<Impl>(std::move(policy), std::move(fn), std::move(drain))) {
  p->channel = std::move(channel);
  p->worker = std::thread([state = p] { state->loop(); });
}
BrowserBridge::~BrowserBridge() {
  retire(); { std::lock_guard lock(p->mutex); p->stopping = true; p->cv.notify_all(); }
  if (p->worker.joinable()) p->worker.join();
}
void BrowserBridge::bind(CefRefPtr<CefBrowser> browser) { p->admission.bind(browser->GetIdentifier(), frameId(browser->GetMainFrame())); }
void BrowserBridge::retire() { p->retire(); }
void BrowserBridge::address(const std::string& url) { if (url != p->admission.policy.url) retire(); }
void BrowserBridge::loaded(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame) {
  retire(); p->current = std::make_shared<std::atomic<bool>>(true);
  p->admission.loaded(browser->GetIdentifier(), frameId(frame), frame->GetURL().ToString());
}
bool BrowserBridge::message(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message) {
  const auto name = message->GetName().ToString();
  if (name != "app-mesh-register" && name != "app-mesh-request" && name != "app-mesh-release") return false;
  if (source != PID_RENDERER || !owner(browser, frame)) return true;
  const auto args = message->GetArgumentList();
  if (args->GetSize() < 2 || args->GetType(0) != VTYPE_STRING || args->GetType(1) != VTYPE_STRING) return true;
  const auto url = frame->GetURL().ToString(), nonce = args->GetString(1).ToString();
  if (args->GetString(0).ToString() != url) return true;
  if (name == "app-mesh-register") {
    const auto token = randomCredential();
    if (!p->admission.issue(browser->GetIdentifier(), frameId(frame), url, nonce, token)) return true;
    p->admittedFrame = frame; p->admittedNonce = nonce;
    auto response = CefProcessMessage::Create("app-mesh-grant"); auto values = response->GetArgumentList();
    values->SetString(0, nonce); values->SetString(1, token); frame->SendProcessMessage(PID_RENDERER, response); return true;
  }
  if (args->GetSize() < 3 || args->GetType(2) != VTYPE_STRING) return true;
  const auto token = args->GetString(2).ToString();
  if (name == "app-mesh-release") {
    if (p->admission.accepts(browser->GetIdentifier(), frameId(frame), url, nonce, token)) retire();
    return true;
  }
  if (args->GetSize() != 6 || args->GetType(3) != VTYPE_INT || args->GetType(4) != VTYPE_STRING || args->GetType(5) != VTYPE_STRING) return true;
  const int sequence = args->GetInt(3); const auto route = args->GetString(4).ToString(), body = args->GetString(5).ToString();
  if (body.size() > (route == "/channel" ? 32768 : 16384)) return true;
  const auto request = parseMeshControl(body, route == "/channel" ? 32768 : 16384);
  if (!request.is_object() || !request.contains("epoch") || !request["epoch"].is_string()) return true;
  const auto epoch = request["epoch"].get<std::string>();
  // Refusals do not mutate consumer leases or replace a legitimate request.
  { std::lock_guard lock(p->mutex); if (route != "/channel" && p->busy) return true; }
  if (!p->admission.request(browser->GetIdentifier(), frameId(frame), url, nonce, token, sequence, route, epoch)) return true;
  if (route == "/channel") {
    Reply result;
    try { if (p->channel) result = p->channel(request, p->current); } catch (...) {}
    if (result.body.size() <= channel::kPageBatchBytes) respond(frame, nonce, sequence, result);
    return true;
  }
  const auto generation = p->admission.generation(); auto active = p->current; auto state = p;
  std::lock_guard lock(p->mutex); p->busy = true;
  p->work = [state, browser, frame, url, nonce, token, sequence, generation, route, request, active] {
    Reply result;
    try { if (*active && state->exchange) result = state->exchange(route, request, active); } catch (...) {}
    if (result.body.size() > 2 * 1024 * 1024 || result.state.size() > 4096 || result.statusText.size() > 256) result = {};
    CefPostTask(TID_UI, new Task([state, browser, frame, url, nonce, token, sequence, generation, result = std::move(result), active] {
      if (!*active || generation != state->admission.generation() || !owner(browser, frame)
        || !state->admission.accepts(browser->GetIdentifier(), frameId(frame), frame->GetURL().ToString(), nonce, token)) return;
      respond(frame, nonce, sequence, result);
    }));
  };
  p->cv.notify_all(); return true;
}

RendererBridge::RendererBridge(CefRefPtr<CefFrame> frame, CefRefPtr<CefV8Context> context)
  : frame_(frame), context_(context), url_(frame->GetURL().ToString()), nonce_(randomCredential()) {}
void RendererBridge::registerPage() {
  auto m = CefProcessMessage::Create("app-mesh-register"); m->GetArgumentList()->SetString(0, url_); m->GetArgumentList()->SetString(1, nonce_); frame_->SendProcessMessage(PID_BROWSER, m);
}
void RendererBridge::release() {
  if (released_) return;
  auto m = CefProcessMessage::Create("app-mesh-release"); auto v = m->GetArgumentList(); v->SetString(0, url_); v->SetString(1, nonce_); v->SetString(2, token_); frame_->SendProcessMessage(PID_BROWSER, m);
  released_ = true; token_.clear(); pending_.clear(); context_ = nullptr; frame_ = nullptr;
}
bool RendererBridge::Execute(const CefString& name, CefRefPtr<CefV8Value>, const CefV8ValueList& args, CefRefPtr<CefV8Value>& result, CefString& exception) {
  const auto current = CefV8Context::GetCurrentContext(), entered = CefV8Context::GetEnteredContext();
  const bool active = !released_ && !retired_ && context_ && current && entered && current->IsSame(context_) && entered->IsSame(context_) && frame_->GetURL().ToString() == url_;
  if (name == "meshActive") { result = CefV8Value::CreateBool(active); return true; }
  if (!active || pending_.size() >= 2 || sequence_ >= INT_MAX - 1
    || args.size() != 3 || !args[0]->IsString() || !args[1]->IsString() || !args[2]->IsFunction()) {
    exception = "Mesh page request refused"; return true;
  }
  const auto route = args[0]->GetStringValue().ToString(), body = args[1]->GetStringValue().ToString();
  const bool channel = name == "channelRequest";
  if ((channel ? route != "/channel" : route != "/connect" && route != "/frame") || body.size() > (channel ? 32768 : 16384)
    || std::any_of(pending_.begin(), pending_.end(), [channel](const auto& entry) { return (entry.second.route == "/channel") == channel; })) { exception = "Mesh page request refused"; return true; }
  const auto request = parseMeshControl(body, channel ? 32768 : 16384);
  if (!request.is_object() || !request.contains("epoch") || !request["epoch"].is_string()) { exception = "Mesh page request refused"; return true; }
  const auto epoch = request["epoch"].get<std::string>();
  if (epoch.empty() || epoch.size() > 80 || epoch.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-") != std::string::npos
    || !channel && (route == "/connect" ? !epoch_.empty() : epoch != epoch_)) { exception = "Mesh page request refused"; return true; }
  if (!channel && route == "/connect") epoch_ = epoch;
  const int sequence = ++sequence_; pending_[sequence] = {args[2], route, body}; send(sequence);
  result = CefV8Value::CreateUndefined(); return true;
}
void RendererBridge::send(int sequence) {
  if (released_ || retired_ || token_.empty() || !pending_.count(sequence)) return;
  const auto& pending = pending_.at(sequence);
  auto m = CefProcessMessage::Create("app-mesh-request"); auto v = m->GetArgumentList();
  v->SetString(0, url_); v->SetString(1, nonce_); v->SetString(2, token_); v->SetInt(3, sequence); v->SetString(4, pending.route); v->SetString(5, pending.body);
  frame_->SendProcessMessage(PID_BROWSER, m);
}
bool RendererBridge::message(CefRefPtr<CefProcessMessage> message) {
  const auto name = message->GetName().ToString();
  if (name != "app-mesh-grant" && name != "app-mesh-response" && name != "app-mesh-revoke") return false;
  auto v = message->GetArgumentList();
  if (released_ || !context_ || !context_->IsValid() || v->GetType(0) != VTYPE_STRING || v->GetString(0).ToString() != nonce_) return true;
  if (name == "app-mesh-revoke") { retired_ = true; token_.clear(); pending_.clear(); return true; }
  if (retired_ || frame_->GetURL().ToString() != url_) return true;
  if (name == "app-mesh-grant") {
    if (token_.empty() && v->GetSize() == 2 && v->GetType(1) == VTYPE_STRING && hexId(v->GetString(1).ToString())) { token_ = v->GetString(1).ToString(); for (const auto& [sequence, entry] : pending_) send(sequence); }
    return true;
  }
  if (v->GetSize() < 5 || !pending_.count(v->GetInt(1))) return true;
  const int sequence = v->GetInt(1);
  if (!context_->Enter()) return true;
  auto response = CefV8Value::CreateObject(nullptr, nullptr);
  response->SetValue("status", CefV8Value::CreateInt(v->GetInt(2)), V8_PROPERTY_ATTRIBUTE_NONE);
  response->SetValue("state", CefV8Value::CreateString(v->GetString(3)), V8_PROPERTY_ATTRIBUTE_NONE);
  response->SetValue("statusText", CefV8Value::CreateString(v->GetString(4)), V8_PROPERTY_ATTRIBUTE_NONE);
  if (v->GetSize() > 5 && v->GetType(5) == VTYPE_BINARY) {
    auto binary = v->GetBinary(5); const auto maximum = pending_.at(sequence).route == "/channel" ? channel::kPageBatchBytes : size_t(2 * 1024 * 1024);
    if (binary->GetSize() <= maximum) {
      std::vector<char> bytes(binary->GetSize()); binary->GetData(bytes.data(), bytes.size(), 0);
      response->SetValue("body", CefV8Value::CreateArrayBufferWithCopy(bytes.data(), bytes.size()), V8_PROPERTY_ATTRIBUTE_NONE);
    }
  }
  auto callback = pending_.at(sequence).callback; pending_.erase(sequence);
  callback->ExecuteFunction(nullptr, {response}); context_->Exit(); return true;
}
}  // namespace meshpage
