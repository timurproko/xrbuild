#include <windows.h>
#include <bcrypt.h>
#include <condition_variable>
#include <mutex>
#include <thread>
#include "include/cef_task.h"
#include "mesh_page_bridge.h"
#include "mesh_control.h"
#include "host_channel.h"
#include "page_channel_pipe.h"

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
bool owner(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame) {
  return browser && frame && frame->IsMain() && browser->GetMainFrame() && frameId(frame) == frameId(browser->GetMainFrame());
}
void respond(CefRefPtr<CefFrame> frame, const std::string& nonce, int sequence, const Reply& result) {
  auto m = CefProcessMessage::Create("app-mesh-response"); auto v = m->GetArgumentList();
  v->SetString(0, nonce); v->SetInt(1, sequence); v->SetInt(2, result.status); v->SetString(3, result.state); v->SetString(4, result.statusText);
  if (!result.body.empty()) v->SetBinary(5, CefBinaryValue::Create(result.body.data(), result.body.size()));
  frame->SendProcessMessage(PID_RENDERER, m);
}
CefRefPtr<CefV8Value> toV8(const Reply& result) {
  auto value = CefV8Value::CreateObject(nullptr, nullptr);
  value->SetValue("status", CefV8Value::CreateInt(result.status), V8_PROPERTY_ATTRIBUTE_NONE);
  value->SetValue("state", CefV8Value::CreateString(result.state), V8_PROPERTY_ATTRIBUTE_NONE);
  value->SetValue("statusText", CefV8Value::CreateString(result.statusText), V8_PROPERTY_ATTRIBUTE_NONE);
  if (!result.body.empty()) value->SetValue("body", CefV8Value::CreateArrayBufferWithCopy(const_cast<char*>(result.body.data()), result.body.size()), V8_PROPERTY_ATTRIBUTE_NONE);
  return value;
}
}
struct BrowserBridge::Impl {
  Admission admission;
  Exchange exchange;
  std::function<void()> drain;
  std::function<Reply(const nlohmann::json&, Current)> channel;
  Current current = std::make_shared<std::atomic<bool>>(false), pageCurrent = std::make_shared<std::atomic<bool>>(false);
  int browserId = 0;
  CefRefPtr<CefFrame> pageFrame;
  std::string documentUrl, nonce, channelToken;
  int channelSequence = -1;
  std::mutex mutex;
  std::condition_variable cv;
  std::function<void()> work;
  bool stopping = false, draining = false, busy = false, pageReady = false;
  uint64_t ticket = 0;
  std::shared_ptr<ChannelPipe> pipe;
  std::thread worker, push;
  Impl(Policy policy, Exchange fn, std::function<void()> stop) : admission(std::move(policy)), exchange(std::move(fn)), drain(std::move(stop)) {}
  bool pageAccepts(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, const std::string& n, const std::string& token) const {
    return pageCurrent->load() && browser->GetIdentifier() == browserId && pageFrame && frameId(frame) == frameId(pageFrame)
      && !nonce.empty() && n == nonce && token == channelToken;
  }
  void loop() {
    for (;;) {
      std::unique_lock lock(mutex); cv.wait(lock, [&] { return stopping || draining || work; });
      if (draining || stopping) {
        draining = false; lock.unlock(); if (drain) drain(); lock.lock(); if (stopping) return;
      }
      if (!work) continue;
      auto fn = std::move(work); work = {}; lock.unlock(); fn();
    }
  }
  void pushLoop() {
    for (;;) {
      std::unique_lock lock(mutex);
      cv.wait(lock, [&] { return stopping || pageReady; });
      if (stopping) return;
      auto active = pageCurrent; auto endpoint = pipe;
      lock.unlock(); Reply result;
      if (!endpoint || !endpoint->accept(*active)) {
        lock.lock(); if (active == pageCurrent) pageReady = false;
        if (endpoint) endpoint->disconnect(); continue;
      }
      try { if (*active && channel) result = channel({{"frames", nlohmann::json::array()}, {"wait", true}}, active); } catch (...) {}
      if (!*active || result.body.size() == 4) continue;
      if (result.status != 200 || result.body.size() > channel::kPageBatchBytes || !endpoint->write(result.body, *active) || !endpoint->acknowledged(*active)) {
        endpoint->disconnect(); lock.lock(); if (active == pageCurrent) pageReady = false;
      }
    }
  }
  void retireMesh() {
    *current = false; admission.retire();
    if (pageFrame && !nonce.empty()) { auto m = CefProcessMessage::Create("app-mesh-revoke"); m->GetArgumentList()->SetString(0, nonce); pageFrame->SendProcessMessage(PID_RENDERER, m); }
    std::lock_guard lock(mutex); ++ticket; work = {}; busy = false; draining = true; cv.notify_all();
  }
  void retire() {
    retireMesh();
    { std::lock_guard lock(mutex); *pageCurrent = false; pageReady = false;
      if (pageFrame && !nonce.empty()) { auto m = CefProcessMessage::Create("app-page-revoke"); m->GetArgumentList()->SetString(0, nonce); pageFrame->SendProcessMessage(PID_RENDERER, m); }
      nonce.clear(); channelToken.clear(); pageFrame = nullptr; cv.notify_all();
    }
    if (channel) channel({{"clear", true}}, pageCurrent);
  }
};
BrowserBridge::BrowserBridge(Policy policy, Exchange fn, std::function<void()> drain, std::function<Reply(const nlohmann::json&, Current)> channel) : p(std::make_shared<Impl>(std::move(policy), std::move(fn), std::move(drain))) {
  p->channel = std::move(channel); p->worker = std::thread([state = p] { state->loop(); }); p->push = std::thread([state = p] { state->pushLoop(); });
}
BrowserBridge::~BrowserBridge() {
  retire(); { std::lock_guard lock(p->mutex); p->stopping = true; p->cv.notify_all(); }
  if (p->push.joinable()) p->push.join(); if (p->worker.joinable()) p->worker.join();
}
void BrowserBridge::bind(CefRefPtr<CefBrowser> browser) { p->browserId = browser->GetIdentifier(); p->admission.bind(p->browserId, frameId(browser->GetMainFrame())); }
void BrowserBridge::retire() { p->retire(); }
void BrowserBridge::address(const std::string& url) { if (url != p->admission.policy.url) p->retireMesh(); }
void BrowserBridge::loaded(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame) {
  retire(); if (!owner(browser, frame) || browser->GetIdentifier() != p->browserId) return;
  std::lock_guard lock(p->mutex); p->pageCurrent = std::make_shared<std::atomic<bool>>(true); p->pageFrame = frame;
  p->documentUrl = frame->GetURL().ToString(); p->channelSequence = -1;
  p->current = std::make_shared<std::atomic<bool>>(true);
  p->admission.loaded(browser->GetIdentifier(), frameId(frame), p->documentUrl);
}
bool BrowserBridge::message(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message) {
  const auto name = message->GetName().ToString();
  if (name != "app-mesh-register" && name != "app-mesh-request" && name != "app-mesh-release" && name != "app-channel-refresh" && name != "app-channel-suspend") return false;
  if (source != PID_RENDERER || !owner(browser, frame) || browser->GetIdentifier() != p->browserId) return true;
  const auto args = message->GetArgumentList();
  if (args->GetSize() < 2 || args->GetType(0) != VTYPE_STRING || args->GetType(1) != VTYPE_STRING) return true;
  const auto nonce = args->GetString(1).ToString();
  if (name == "app-mesh-register") {
    if (!p->pageCurrent->load() || !p->nonce.empty() || !hexId(nonce) || args->GetString(0).ToString() != p->documentUrl
      || args->GetSize() != 3 || args->GetType(2) != VTYPE_INT || args->GetInt(2) <= 0) return true;
    const auto channelToken = randomCredential(), meshToken = randomCredential();
    const auto pipe = ChannelPipe::server(channelToken, DWORD(args->GetInt(2)));
    if (!pipe) return true;
    const bool mesh = p->admission.issue(browser->GetIdentifier(), frameId(frame), frame->GetURL().ToString(), nonce, meshToken);
    { std::lock_guard lock(p->mutex); p->nonce = nonce; p->channelToken = channelToken; p->pipe = pipe; }
    auto response = CefProcessMessage::Create("app-mesh-grant"); auto v = response->GetArgumentList();
    v->SetString(0, nonce); v->SetString(1, channelToken); v->SetString(2, mesh ? meshToken : ""); v->SetInt(3, int(GetCurrentProcessId())); frame->SendProcessMessage(PID_RENDERER, response);
    return true;
  }
  if (args->GetSize() < 3 || args->GetType(2) != VTYPE_STRING) return true;
  const auto token = args->GetString(2).ToString();
  if (name == "app-mesh-release") { if (p->pageAccepts(browser, frame, nonce, token)) retire(); return true; }
  if (name == "app-channel-refresh" || name == "app-channel-suspend") {
    if (!p->pageAccepts(browser, frame, nonce, token)) return true;
    const bool ready = name == "app-channel-refresh";
    if (!ready) { std::lock_guard lock(p->mutex); p->pageReady = false; }
    if (p->channel) p->channel({{"frames", nlohmann::json::array()}, {"seed", ready}, {"clear", !ready}}, p->pageCurrent);
    { std::lock_guard lock(p->mutex); p->pageReady = ready && bool(p->channel); p->cv.notify_all(); }
    return true;
  }
  if (args->GetSize() != 6 || args->GetType(3) != VTYPE_INT || args->GetType(4) != VTYPE_STRING || args->GetType(5) != VTYPE_STRING) return true;
  const int sequence = args->GetInt(3); const auto route = args->GetString(4).ToString(), body = args->GetString(5).ToString();
  const auto refuse = [&](int status) { respond(frame, nonce, sequence, {status}); };
  const bool channel = route == "/channel";
  if (body.size() > (channel ? 32768 : 16384)) { refuse(413); return true; }
  auto request = parseMeshControl(body, channel ? 32768 : 16384);
  if (!request.is_object() || !request.contains("epoch") || !request["epoch"].is_string()) { refuse(400); return true; }
  if (channel) {
    if (!p->pageAccepts(browser, frame, nonce, token) || sequence <= p->channelSequence) { refuse(403); return true; }
    p->channelSequence = sequence; request["wait"] = false;
    Reply result; try { if (p->channel) result = p->channel(request, p->pageCurrent); } catch (...) {}
    if (result.body.size() > channel::kPageBatchBytes) result = {};
    respond(frame, nonce, sequence, result); return true;
  }
  std::lock_guard lock(p->mutex);
  if (p->busy && route != "/connect") { refuse(429); return true; }
  if (!p->admission.request(browser->GetIdentifier(), frameId(frame), frame->GetURL().ToString(), nonce, token, sequence, route, request["epoch"])) { refuse(403); return true; }
  // An admitted retry can reach the browser before the timed-out connect releases the worker.
  // Keep one exchange in flight and report a transport timeout, not a gateway refusal.
  if (p->busy) { refuse(408); return true; }
  const auto generation = p->admission.generation(); auto active = p->current; auto state = p;
  p->busy = true; const auto ticket = ++p->ticket;
  p->work = [state, browser, frame, nonce, token, sequence, generation, route, request, active, ticket] {
    Reply result; try { if (*active && state->exchange) result = state->exchange(route, request, active); } catch (...) {}
    if (result.body.size() > 2 * 1024 * 1024 || result.state.size() > 4096 || result.statusText.size() > 256) result = {};
    // Release admission BEFORE making the reply visible. An older retired job
    // cannot clear a replacement document's busy flag.
    { std::lock_guard guard(state->mutex); if (state->ticket == ticket) state->busy = false; }
    CefPostTask(TID_UI, new Task([state, browser, frame, nonce, token, sequence, generation, result = std::move(result), active] {
      if (!*active || generation != state->admission.generation() || !owner(browser, frame)
        || !state->admission.accepts(browser->GetIdentifier(), frameId(frame), frame->GetURL().ToString(), nonce, token)) return;
      respond(frame, nonce, sequence, result);
    }));
  };
  p->cv.notify_all(); return true;
}

struct RendererBridge::Reader : std::enable_shared_from_this<Reader> {
  std::atomic<bool> running{true};
  HANDLE delivered = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  std::thread worker;
  ~Reader() { stop(); if (delivered) CloseHandle(delivered); }
  void stop() { running = false; if (delivered) SetEvent(delivered); if (worker.joinable()) worker.join(); }
  void start(RendererBridge* owner, const std::string& capability, DWORD browser) {
    if (!delivered) { running = false; owner->pushReply({503}); return; }
    worker = std::thread([this, owner, capability, browser] {
      auto pipe = ChannelPipe::client(capability, browser, running);
      while (running && pipe) {
        Reply reply; reply.status = 200;
        if (!pipe->read(reply.body, running)) break;
        CefRefPtr<RendererBridge> target(owner); auto reader = shared_from_this();
        if (!CefPostTask(TID_RENDERER, new Task([target, reader, reply = std::move(reply)] {
          if (reader->running) target->pushReply(reply); SetEvent(reader->delivered);
        }))) break;
        while (running && WaitForSingleObject(delivered, 50) == WAIT_TIMEOUT) {}
        if (!running || !pipe->acknowledge(running)) break;
      }
      if (running.exchange(false)) {
        CefRefPtr<RendererBridge> target(owner);
        CefPostTask(TID_RENDERER, new Task([target] { target->pushReply({503}); }));
      }
    });
  }
};
void RendererBridge::pushReply(const Reply& reply) {
  if (released_ || !context_ || !context_->IsValid() || !context_->Enter()) return;
  auto value = toV8(reply); auto listeners = listeners_;
  for (const auto& [id, callback] : listeners) if (listeners_.count(id)) callback->ExecuteFunction(nullptr, {value});
  context_->Exit();
}
RendererBridge::~RendererBridge() { if (reader_) reader_->stop(); }
RendererBridge::RendererBridge(CefRefPtr<CefFrame> frame, CefRefPtr<CefV8Context> context, bool meshEligible)
  : frame_(frame), context_(context), url_(frame->GetURL().ToString()), nonce_(randomCredential()), retired_(!meshEligible) {}
bool RendererBridge::active(bool mesh) const {
  const auto current = CefV8Context::GetCurrentContext(), entered = CefV8Context::GetEnteredContext();
  return !released_ && context_ && current && entered && current->IsSame(context_) && entered->IsSame(context_)
    && (mesh || !reader_ || reader_->running) && (!mesh || !retired_ && frame_->GetURL().ToString() == url_);
}
void RendererBridge::registerPage() {
  auto m = CefProcessMessage::Create("app-mesh-register"); m->GetArgumentList()->SetString(0, url_); m->GetArgumentList()->SetString(1, nonce_); m->GetArgumentList()->SetInt(2, int(GetCurrentProcessId())); frame_->SendProcessMessage(PID_BROWSER, m);
}
void RendererBridge::release() {
  if (released_) return;
  auto m = CefProcessMessage::Create("app-mesh-release"); auto v = m->GetArgumentList(); v->SetString(0, url_); v->SetString(1, nonce_); v->SetString(2, channelToken_); frame_->SendProcessMessage(PID_BROWSER, m);
  released_ = true; if (reader_) reader_->stop(); reader_.reset(); token_.clear(); channelToken_.clear(); pending_.clear(); listeners_.clear(); context_ = nullptr; frame_ = nullptr;
}
void RendererBridge::seed() {
  if (channelToken_.empty() || listeners_.empty()) return;
  auto m = CefProcessMessage::Create("app-channel-refresh"); auto v = m->GetArgumentList();
  v->SetString(0, url_); v->SetString(1, nonce_); v->SetString(2, channelToken_); frame_->SendProcessMessage(PID_BROWSER, m);
}
void RendererBridge::finish(int sequence, const Reply& result) {
  if (!pending_.count(sequence)) return;
  auto pending = pending_.at(sequence); pending_.erase(sequence);
  if (released_ || !context_ || !context_->IsValid() || !context_->Enter()) return;
  if (pending.route == "/connect" && result.status >= 200 && result.status < 300) epoch_ = pending.epoch;
  pending.callback->ExecuteFunction(nullptr, {toV8(result)}); context_->Exit();
}
void RendererBridge::meshRetired() {
  retired_ = true; token_.clear();
  std::vector<int> retired; for (const auto& [id, request] : pending_) if (request.route != "/channel") retired.push_back(id);
  for (const auto id : retired) finish(id, {410});
}
bool RendererBridge::Execute(const CefString& name, CefRefPtr<CefV8Value>, const CefV8ValueList& args, CefRefPtr<CefV8Value>& result, CefString& exception) {
  const bool channel = name == "channelRequest";
  if (name == "meshActive" || name == "channelActive") { result = CefV8Value::CreateBool(active(name == "meshActive")); return true; }
  if (name == "channelListen" || name == "channelUnlisten") {
    if (!active(false) || args.size() != 1) { exception = "Page channel request refused"; return true; }
    if (name == "channelUnlisten") {
      if (!args[0]->IsInt()) { exception = "Page channel request refused"; return true; }
      listeners_.erase(args[0]->GetIntValue());
      if (listeners_.empty() && !channelToken_.empty()) {
        auto m = CefProcessMessage::Create("app-channel-suspend"); auto v = m->GetArgumentList(); v->SetString(0, url_); v->SetString(1, nonce_); v->SetString(2, channelToken_); frame_->SendProcessMessage(PID_BROWSER, m);
      } return true;
    }
    if (!args[0]->IsFunction() || listeners_.size() >= 8 || listener_ == INT_MAX) { exception = "Page channel request refused"; return true; }
    result = CefV8Value::CreateInt(++listener_); listeners_[listener_] = args[0]; seed(); return true;
  }
  if (!active(!channel) || pending_.size() >= 9 || sequence_ >= INT_MAX - 1
    || args.size() != 3 || !args[0]->IsString() || !args[1]->IsString() || !args[2]->IsFunction()) { exception = "Mesh page request refused"; return true; }
  const auto route = args[0]->GetStringValue().ToString(), body = args[1]->GetStringValue().ToString();
  if ((channel ? route != "/channel" : route != "/connect" && route != "/frame") || body.size() > (channel ? 32768 : 16384)
    || (channel ? std::count_if(pending_.begin(), pending_.end(), [](const auto& entry) { return entry.second.route == "/channel"; }) >= 8
      : std::any_of(pending_.begin(), pending_.end(), [](const auto& entry) { return entry.second.route != "/channel"; }))) { exception = "Mesh page request refused"; return true; }
  const auto request = parseMeshControl(body, channel ? 32768 : 16384);
  if (!request.is_object() || !request.contains("epoch") || !request["epoch"].is_string()) { exception = "Mesh page request refused"; return true; }
  const auto epoch = request["epoch"].get<std::string>();
  if (epoch.empty() || epoch.size() > 80 || epoch.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-") != std::string::npos
    || !channel && (route == "/connect" ? !epoch_.empty() && epoch != epoch_ : epoch != epoch_)) { exception = "Mesh page request refused"; return true; }
  const int sequence = ++sequence_; pending_[sequence] = {args[2], route, body, epoch}; send(sequence);
  CefRefPtr<RendererBridge> self(this);
  CefPostDelayedTask(TID_RENDERER, new Task([self, sequence] { self->finish(sequence, {408}); }), route == "/connect" || channel ? 2000 : 1000);
  result = CefV8Value::CreateUndefined(); return true;
}
void RendererBridge::send(int sequence) {
  if (released_ || !pending_.count(sequence)) return;
  const auto& pending = pending_.at(sequence); const auto token = pending.route == "/channel" ? channelToken_ : token_;
  if (token.empty()) return;
  auto m = CefProcessMessage::Create("app-mesh-request"); auto v = m->GetArgumentList();
  v->SetString(0, url_); v->SetString(1, nonce_); v->SetString(2, token); v->SetInt(3, sequence); v->SetString(4, pending.route); v->SetString(5, pending.body);
  frame_->SendProcessMessage(PID_BROWSER, m);
}
bool RendererBridge::message(CefRefPtr<CefProcessMessage> message) {
  const auto name = message->GetName().ToString();
  if (name != "app-mesh-grant" && name != "app-mesh-response" && name != "app-mesh-revoke" && name != "app-page-revoke") return false;
  auto v = message->GetArgumentList();
  if (released_ || !context_ || !context_->IsValid() || v->GetType(0) != VTYPE_STRING || v->GetString(0).ToString() != nonce_) return true;
  if (name == "app-mesh-revoke") { meshRetired(); return true; }
  if (name == "app-page-revoke") { release(); return true; }
  if (name == "app-mesh-grant") {
    if (channelToken_.empty() && v->GetSize() == 4 && hexId(v->GetString(1).ToString()) && v->GetType(3) == VTYPE_INT && v->GetInt(3) > 0) {
      channelToken_ = v->GetString(1).ToString(); token_ = v->GetString(2).ToString(); if (token_.empty()) meshRetired();
      reader_ = std::make_shared<Reader>(); reader_->start(this, channelToken_, DWORD(v->GetInt(3)));
      std::vector<int> ids; for (const auto& [id, request] : pending_) ids.push_back(id); for (const auto id : ids) send(id); seed();
    } return true;
  }
  if (v->GetSize() < 5 || !pending_.count(v->GetInt(1))) return true;
  const int sequence = v->GetInt(1); Reply reply{v->GetInt(2), v->GetString(3), v->GetString(4)};
  if (v->GetSize() > 5 && v->GetType(5) == VTYPE_BINARY) {
    const auto binary = v->GetBinary(5); const auto maximum = pending_.at(sequence).route == "/channel" ? channel::kPageBatchBytes : size_t(2 * 1024 * 1024);
    if (binary->GetSize() > maximum) { finish(sequence, {413}); return true; }
    reply.body.resize(binary->GetSize()); binary->GetData(reply.body.data(), reply.body.size(), 0);
  }
  finish(sequence, reply); return true;
}
}  // namespace meshpage
