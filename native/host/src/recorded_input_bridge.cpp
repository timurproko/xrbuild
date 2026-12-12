#include "recorded_input_bridge.h"
#include "mesh_page_bridge.h" // shared cryptographic credential generator, not mesh authorization
#include "include/cef_task.h"
#include <set>

namespace recordedinput {
namespace {
class Task : public CefTask {
 public:
  explicit Task(std::function<void()> fn) : fn_(std::move(fn)) {}
  void Execute() override { fn_(); }
  IMPLEMENT_REFCOUNTING(Task);
 private: std::function<void()> fn_;
};
Route route(const Json& value) {
  return {value.at("url").get<std::string>(), value.at("appId").get<std::string>(), value.at("surfaceId").get<std::string>(), value.at("enabledKinds").get<std::vector<std::string>>()};
}
bool key(const std::string& value) { return value.size() == 64 && value.find_first_not_of("0123456789abcdef") == std::string::npos; }
void post(CefRefPtr<CefFrame> frame, const std::string& context, const Json& packet) {
  if (!frame || !frame->IsValid()) return;
  auto message = CefProcessMessage::Create("recorded-input-deliver");
  message->GetArgumentList()->SetString(0, context); message->GetArgumentList()->SetString(1, packet.dump()); frame->SendProcessMessage(PID_RENDERER, message);
}
}
struct BrowserBridge::Impl : public std::enable_shared_from_this<Impl> {
  struct Scope {
    CefRefPtr<CefFrame> frame;
    std::string key, url;
    uint64_t generation = 0, rendererSerial = 0;
    bool retired = false, alive = true, leaseSeen = false;
    Json permit;
    std::optional<DocumentGrant> grant;
    std::map<uint64_t, bool> operations; // exact cleanup requests may survive data retirement
  };
  Session session;
  std::shared_ptr<DocumentAuthority> authority;
  CefRefPtr<CefBrowser> browser;
  std::map<std::string, Scope> scopes;
  std::function<Json()> modes;
  uint64_t generation = 0, rendererSerial = 0;
  std::string observedFrame;
  bool closed = false;
  Impl(Json boot, std::function<Json()> available) : session(boot), modes(std::move(available)) {
    authority = std::make_shared<DocumentAuthority>(boot.at("epoch"), std::vector<Route>{route(boot.at("root"))}, meshpage::randomCredential);
  }
  bool current(const Scope& s, bool cleanup = false) const {
    if (closed || !session.active() || !browser || !s.alive || !s.frame || !s.frame->IsValid() || !browser->GetMainFrame()
        || s.frame->GetBrowser()->GetIdentifier() != browser->GetIdentifier() || !s.frame->IsMain()
        || s.frame->GetIdentifier() != browser->GetMainFrame()->GetIdentifier() || !s.grant) return false;
    return cleanup || !s.retired && authority->accepts(browser->GetIdentifier(), s.frame->GetIdentifier().ToString(), true,
      s.frame->GetURL().ToString(), s.grant->runEpoch, s.grant->generation, s.grant->nonce);
  }
  bool owns(CefRefPtr<CefBrowser> candidate) const { return !closed && browser && candidate && candidate->GetIdentifier() == browser->GetIdentifier(); }
  void retire(Scope& s) {
    if (s.retired) return;
    s.retired = true;
    post(s.frame, s.key, {{"version", 1}, {"type", "retire"}});
    session.publish({{"type", "retire"}, {"context", s.key}});
  }
  void retireCurrent() { for (auto& [id, s] : scopes) retire(s); }
  void lost(Scope& s, const std::string& reason = "renderer-lost") {
    retire(s); s.alive = false;
    if (s.grant) authority->contextLost(s.grant->browser, s.grant->frame, true, s.grant->generation, s.grant->nonce);
    session.publish({{"type", "lost"}, {"context", s.key}, {"reason", reason}}); s.frame = nullptr;
  }
  void forget(const std::string& id) {
    auto found = scopes.find(id); if (found == scopes.end()) return;
    retire(found->second);
    for (const auto& [operation, cleanup] : found->second.operations) session.finish(operation);
    post(found->second.frame, id, {{"version", 1}, {"type", "forget"}}); scopes.erase(found);
  }
  Json support(const Json& declared) {
    if (!declared.is_array() || declared.size() > 32) throw std::invalid_argument("native-support");
    const Json native = modes ? modes() : Json::array();
    if (!native.is_array() || native.size() > 32) throw std::invalid_argument("native-support");
    auto filtered = Json::array();
    for (const auto& d : declared) for (const auto& n : native) {
      if (d.at("kind") != n.at("kind") || d.at("schema") != n.at("schema") || d.at("mode") != n.at("mode")) continue;
      const bool available = n.at("available").get<bool>() && d.at("available").get<bool>();
      filtered.push_back({{"kind", d.at("kind")}, {"schema", d.at("schema")}, {"mode", d.at("mode")}, {"enabled", false},
        {"available", available}, {"reason", available ? Json("") : n.at("available").get<bool>() ? d.at("reason") : n.at("reason")}});
    }
    return filtered;
  }
  void core(Json packet) {
    try {
      const std::string id = packet.at("context"); const std::string type = packet.at("type");
      auto found = scopes.find(id);
      if (type == "forget") { forget(id); return; }
      if (found == scopes.end()) {
        if (type == "request") { session.finish(packet.at("id")); session.publish({{"type", "reply"}, {"context", id}, {"id", packet.at("id")}, {"error", "consumer-retired"}}); }
        return;
      }
      auto& s = found->second;
      if (type == "bind") {
        if (s.retired || !s.alive || !s.permit.is_null() || s.generation != generation || !browser || !browser->GetMainFrame() || !s.frame || !s.frame->IsValid()
            || s.frame->GetIdentifier() != browser->GetMainFrame()->GetIdentifier() || s.frame->GetURL().ToString() != s.url) return;
        auto approved = route(packet.at("route")); const auto& permit = packet.at("permit");
        if (approved.url != s.url || permit.at("targetEpoch") != session.bootstrap().at("epoch") || permit.at("surfaceId") != approved.surfaceId
            || permit.at("enabledKinds") != approved.enabledKinds) throw std::invalid_argument("native-permit");
        authority->retire();
        if (!authority->approveNextDocument(approved)) throw std::invalid_argument("native-route");
        authority->loaded(browser->GetIdentifier(), s.frame->GetIdentifier().ToString(), true, s.url);
        if (!authority->current()) throw std::invalid_argument("native-route");
        s.grant = authority->current(); s.permit = permit;
        post(s.frame, id, {{"version", 1}, {"type", "bind"}, {"permit", permit}}); return;
      }
      if (type == "cancel") {
        const auto operation = packet.at("id").get<uint64_t>(); s.operations.erase(operation);
        post(s.frame, id, {{"version", 1}, {"type", "cancel"}, {"id", operation}}); return;
      }
      const auto operation = packet.at("id").get<uint64_t>();
      if (!session.pending(operation)) return; // cancelled before this UI task could forward it
      const auto& request = packet.at("request");
      const bool cleanup = request.value("role", "") == "control" && request.value("action", "") == "release";
      if (!current(s, cleanup) || s.permit.is_null() || request.at("targetId") != s.permit.at("targetId")
          || request.at("targetEpoch") != s.permit.at("targetEpoch") || request.at("consumerEpoch") != s.permit.at("consumerEpoch")) {
        session.finish(operation); session.publish({{"type", "reply"}, {"context", id}, {"id", operation}, {"error", "consumer-retired"}}); return;
      }
      if (request.value("role", "") == "adopt") s.leaseSeen = true;
      s.operations.emplace(operation, cleanup);
      post(s.frame, id, {{"version", 1}, {"type", "request"}, {"id", operation}, {"request", request}});
    } catch (...) { session.fail(); }
  }
};
std::shared_ptr<BrowserBridge> BrowserBridge::create(Json bootstrap, std::function<Json()> modes) {
  try {
    if (!bootstrap.is_object()) return {};
    auto p = std::make_shared<Impl>(std::move(bootstrap), std::move(modes)); std::weak_ptr<Impl> weak = p;
    p->authority->onRetire = [weak](const DocumentGrant& grant) {
      if (const auto p = weak.lock()) for (auto& [id, s] : p->scopes) if (s.grant && s.grant->generation == grant.generation && s.grant->nonce == grant.nonce) p->retire(s);
    };
    p->session.onPacket = [weak](Json packet) {
      if (!CefPostTask(TID_UI, new Task([weak, packet = std::move(packet)]() mutable {
        if (const auto p = weak.lock()) { if (!p->closed && p->session.active()) p->core(std::move(packet)); p->session.dispatched(); }
      }))) if (const auto p = weak.lock()) p->session.fail();
    };
    p->session.onLost = [weak] { CefPostTask(TID_UI, new Task([weak] { if (const auto p = weak.lock()) { p->retireCurrent(); p->authority->retire(); } })); };
    if (!p->session.start()) return {};
    return std::shared_ptr<BrowserBridge>(new BrowserBridge(p));
  } catch (...) { return {}; }
}
BrowserBridge::~BrowserBridge() { close(); }
std::shared_ptr<DocumentAuthority> BrowserBridge::authority() const { return p_->authority; }
std::string BrowserBridge::url() const { return p_->session.url(); }
void BrowserBridge::bind(CefRefPtr<CefBrowser> browser) { if (!p_->closed && !p_->browser && browser) { p_->browser = browser; p_->authority->bind(browser->GetIdentifier()); } }
void BrowserBridge::loaded(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame) {
  if (!p_->owns(browser) || !frame || !frame->IsMain() || !p_->session.active()) return;
  // Retry registration after commit if the renderer's first notification arrived before the browser URL.
  auto message = CefProcessMessage::Create("recorded-input-register"); frame->SendProcessMessage(PID_RENDERER, message);
}
void BrowserBridge::beforeBrowse(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame) {
  if (p_->owns(browser) && frame && frame->IsMain()) { p_->retireCurrent(); p_->authority->beforeBrowse(browser->GetIdentifier(), true); }
}
void BrowserBridge::address(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, const std::string& url) {
  if (p_->owns(browser) && frame && frame->IsMain()) {
    for (auto& [id, s] : p_->scopes) if (s.url != url) p_->retire(s);
    p_->authority->address(browser->GetIdentifier(), frame->GetIdentifier().ToString(), true, url);
  }
}
void BrowserBridge::rendererLost(CefRefPtr<CefBrowser> browser) {
  if (!p_->owns(browser)) return;
  p_->retireCurrent(); for (auto& [id, s] : p_->scopes) p_->lost(s); p_->authority->rendererLost(browser->GetIdentifier()); p_->session.fail();
}
void BrowserBridge::close(CefRefPtr<CefBrowser> browser) {
  if (p_->closed || browser && !p_->owns(browser)) return;
  p_->retireCurrent(); if (p_->browser) p_->authority->close(p_->browser->GetIdentifier()); p_->closed = true; p_->session.close(); p_->scopes.clear(); p_->browser = nullptr;
}
bool BrowserBridge::message(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message) {
  const auto name = message->GetName().ToString();
  if (name != "recorded-input-created" && name != "recorded-input-released" && name != "recorded-input-packet") return false;
  if (p_->closed || !p_->session.active() || source != PID_RENDERER || !browser || !p_->browser || browser->GetIdentifier() != p_->browser->GetIdentifier()
      || !frame || !frame->IsMain() || !browser->GetMainFrame() || frame->GetIdentifier() != browser->GetMainFrame()->GetIdentifier()) return true;
  try {
    const auto args = message->GetArgumentList();
    if (args->GetSize() != 4 || args->GetType(0) != VTYPE_STRING || args->GetType(1) != VTYPE_STRING || args->GetType(2) != VTYPE_STRING || args->GetType(3) != VTYPE_STRING) return true;
    const std::string id = args->GetString(0).ToString(), serial = args->GetString(1).ToString(), url = args->GetString(2).ToString();
    if (!key(id) || serial.empty() || serial.size() > 16 || serial.find_first_not_of("0123456789") != std::string::npos || url.size() > 8192) return true;
    const uint64_t rendererSerial = std::stoull(serial); auto found = p_->scopes.find(id);
    if (!rendererSerial || rendererSerial > 9007199254740991ULL) return true;
    if (name == "recorded-input-created") {
      const auto frameId = frame->GetIdentifier().ToString();
      // CEF has already established the actual current main frame above. Renderer counters
      // restart across processes: compare local serials ONLY within that exact frame.
      if (found != p_->scopes.end() || frame->GetURL().ToString() != url
          || frameId == p_->observedFrame && rendererSerial <= p_->rendererSerial) return true;
      if (p_->generation >= 9007199254740991ULL) throw std::invalid_argument("native-generation-bound");
      p_->retireCurrent();
      std::vector<std::string> discard;
      for (const auto& [old, s] : p_->scopes) if (s.retired && !s.leaseSeen && s.operations.empty()) discard.push_back(old);
      for (const auto& old : discard) p_->forget(old);
      if (p_->scopes.size() >= 2) throw std::invalid_argument("native-context-bound");
      const auto generation = ++p_->generation; // Sole run-wide observation clock, owned by the browser.
      p_->observedFrame = frameId; p_->rendererSerial = rendererSerial;
      Impl::Scope s; s.frame = frame; s.key = id; s.url = url; s.generation = generation; s.rendererSerial = rendererSerial; p_->scopes.emplace(id, std::move(s));
      p_->session.publish({{"type", "document"}, {"context", id}, {"runEpoch", p_->session.bootstrap().at("epoch")}, {"browserId", browser->GetIdentifier()},
        {"frameId", frame->GetIdentifier().ToString()}, {"documentGeneration", generation}, {"url", url}, {"isMainFrame", true}}); return true;
    }
    if (found == p_->scopes.end() || found->second.rendererSerial != rendererSerial || found->second.url != url
        || !found->second.frame || found->second.frame->GetIdentifier() != frame->GetIdentifier()) return true;
    auto& s = found->second;
    if (name == "recorded-input-released") { p_->lost(s, args->GetString(3).ToString()); return true; }
    const std::string text = args->GetString(3).ToString(); if (text.empty() || text.size() > kResponseBytes) throw std::invalid_argument("native-response-bound");
    auto packet = parseLaneJson(text); if (!packet.is_object() || packet.value("version", 0) != 1) throw std::invalid_argument("native-response");
    const auto type = packet.value("type", "");
    if (type == "ready" || type == "support") {
      if (!p_->current(s)) return true;
      packet["supported"] = p_->support(packet.at("supported"));
    } else if (type == "reply") {
      const auto operation = packet.at("id").get<uint64_t>(); const auto pending = s.operations.find(operation);
      if (pending == s.operations.end() || !p_->current(s, pending->second) || !p_->session.pending(operation)) return true;
      s.operations.erase(pending); p_->session.finish(operation);
    } else if (type == "resync") { if (!p_->current(s, true)) return true; }
    else if (type != "fault" || !p_->current(s, true)) return true;
    packet["context"] = id; p_->session.publish(std::move(packet));
    if (type == "support") {
      auto admitted = CefProcessMessage::Create("recorded-input-sent"); admitted->GetArgumentList()->SetString(0, id);
      admitted->GetArgumentList()->SetString(1, "support"); frame->SendProcessMessage(PID_RENDERER, admitted);
    }
  } catch (...) { p_->session.fail(); }
  return true;
}

RendererBridge::RendererBridge(CefRefPtr<CefFrame> frame, CefRefPtr<CefV8Context> context, uint64_t serial)
  : frame_(frame), context_(context), key_(meshpage::randomCredential()), url_(frame->GetURL()), serial_(serial), browserId_(frame->GetBrowser()->GetIdentifier()), frameId_(frame->GetIdentifier()) {}
RendererBridge::~RendererBridge() { release("handler-destroyed"); }
bool RendererBridge::owns(CefRefPtr<CefV8Context> context) const { return context_ && context && context_->IsSame(context); }
bool RendererBridge::ownsBrowser(int browser) const { return browserId_ == browser; }
bool RendererBridge::ownsFrame(CefRefPtr<CefFrame> frame) const { return frame_ && frame && frameId_ == frame->GetIdentifier().ToString() && frame->GetBrowser() && ownsBrowser(frame->GetBrowser()->GetIdentifier()); }
void RendererBridge::send(const std::string& name, const std::string& text) {
  if (released_ || !frame_ || !frame_->IsValid()) return;
  auto message = CefProcessMessage::Create(name); auto args = message->GetArgumentList();
  args->SetString(0, key_); args->SetString(1, std::to_string(serial_)); args->SetString(2, url_); args->SetString(3, text); frame_->SendProcessMessage(PID_BROWSER, message);
}
void RendererBridge::registerPage() { send("recorded-input-created"); }
void RendererBridge::deliver(const std::string& text) {
  if (released_ || !context_ || !context_->IsValid()) return;
  if (!listener_) { if (pendingBind_.empty() && text.size() <= kResponseBytes) pendingBind_ = text; else send("recorded-input-packet", R"({"version":1,"type":"fault","error":"native-listener-unavailable"})"); return; }
  if (!context_->Enter()) return;
  listener_->ExecuteFunctionWithContext(context_, nullptr, {CefV8Value::CreateString(text)}); context_->Exit();
}
void RendererBridge::release(const char* reason) {
  if (released_) return;
  if (bound_) deliver(R"({"version":1,"type":"retire"})");
  send("recorded-input-released", reason); released_ = true; listener_ = nullptr; context_ = nullptr; frame_ = nullptr; pendingBind_.clear();
}
bool RendererBridge::message(CefRefPtr<CefProcessMessage> message) {
  const auto name = message->GetName().ToString();
  if (name == "recorded-input-register") { if (!released_) registerPage(); return true; }
  if (name != "recorded-input-deliver" && name != "recorded-input-sent") return false;
  const auto args = message->GetArgumentList();
  if (args->GetSize() != 2 || args->GetType(0) != VTYPE_STRING || args->GetType(1) != VTYPE_STRING || args->GetString(0).ToString() != key_) return false;
  const auto text = args->GetString(1).ToString();
  if (name == "recorded-input-sent") { if (text == "support") supportPending_ = false; return true; }
  try {
    if (text.size() > kLaneBytes) throw std::invalid_argument("native-bound");
    const auto packet = parseLaneJson(text);
    if (packet.value("type", "") == "forget") { release("core-forgot"); return true; }
    const auto type = packet.value("type", "");
    if (type == "bind") { if (bound_) throw std::invalid_argument("native-binding"); bound_ = true; }
    if (type == "cancel") pending_.erase(packet.at("id").get<uint64_t>());
    if (type == "request") {
      if (pending_.size() >= 2 || !pending_.insert(packet.at("id").get<uint64_t>()).second) throw std::invalid_argument("native-capacity");
      const auto& r = packet.at("request"); if (r.value("role", "") == "control" && r.value("action", "") == "release") resyncAllowed_ = true;
    }
    deliver(text);
  } catch (...) { release("renderer-protocol"); }
  return true;
}
bool RendererBridge::Execute(const CefString& name, CefRefPtr<CefV8Value>, const CefV8ValueList& args, CefRefPtr<CefV8Value>& result, CefString&) {
  result = CefV8Value::CreateBool(false);
  const auto entered = CefV8Context::GetEnteredContext();
  if (released_ || !context_ || !context_->IsValid() || !owns(CefV8Context::GetCurrentContext()) || !entered || !owns(entered)) return true;
  try {
    if (name == "recordedInputListen" && args.size() == 1 && args[0]->IsFunction() && !listener_) {
      listener_ = args[0]; result = CefV8Value::CreateBool(true);
      if (!pendingBind_.empty()) { auto text = std::move(pendingBind_); pendingBind_.clear(); deliver(text); }
    } else if (name == "recordedInputSend" && bound_ && args.size() == 1 && args[0]->IsString()) {
      const auto text = args[0]->GetStringValue().ToString();
      if (text.empty() || text.size() > kResponseBytes) return true;
      const auto packet = parseLaneJson(text); const std::string type = packet.value("type", "");
      if (packet.value("version", 0) != 1 || (type != "ready" && type != "support" && type != "reply" && type != "resync" && type != "fault")) return true;
      // Finite renderer->browser IPC, even if page code calls the bridge maliciously.
      if (type == "ready") { if (readySent_) return true; readySent_ = true; }
      if (type == "support") { if (supportPending_) return true; supportPending_ = true; }
      if (type == "reply") { if (!packet.contains("id") || !packet["id"].is_number_unsigned() || !pending_.erase(packet["id"].get<uint64_t>())) return true; }
      if (type == "resync") { if (!resyncAllowed_) return true; resyncAllowed_ = false; }
      if (type == "fault") { if (faultSent_) return true; faultSent_ = true; }
      send("recorded-input-packet", text); result = CefV8Value::CreateBool(true);
    }
  } catch (...) {}
  return true;
}
} // namespace recordedinput
