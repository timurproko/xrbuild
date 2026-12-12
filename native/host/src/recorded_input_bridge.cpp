#include "recorded_input_bridge.h"
#include "mesh_page_bridge.h" // shared cryptographic credential generator, not mesh authorization
#include "include/cef_task.h"
#include "include/cef_values.h"
#include <set>
#include <stdexcept>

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
constexpr uint32_t flagOf(auto v) { return static_cast<uint32_t>(v); }
static_assert(mouse::kShift == flagOf(EVENTFLAG_SHIFT_DOWN) && mouse::kControl == flagOf(EVENTFLAG_CONTROL_DOWN) && mouse::kAlt == flagOf(EVENTFLAG_ALT_DOWN)
  && mouse::kCommand == flagOf(EVENTFLAG_COMMAND_DOWN) && mouse::kCapsLock == flagOf(EVENTFLAG_CAPS_LOCK_ON) && mouse::kLeft == flagOf(EVENTFLAG_LEFT_MOUSE_BUTTON)
  && mouse::kMiddle == flagOf(EVENTFLAG_MIDDLE_MOUSE_BUTTON) && mouse::kRight == flagOf(EVENTFLAG_RIGHT_MOUSE_BUTTON), "CEF event flags");
// Real native CEF input for the leased app surface. Back/forward use the CEF DevTools input
// dispatcher (five-button support); never an untrusted DOM dispatchEvent fallback or OS injection.
void injectMouse(CefRefPtr<CefBrowser> browser, const mouse::NativeEvent& e, const std::function<void()>& transition) {
  auto host = browser ? browser->GetHost() : nullptr; if (!host) throw std::invalid_argument("consumer-retired");
  const bool press = e.type == mouse::NativeEvent::Down || e.type == mouse::NativeEvent::Up;
  if (e.devtools && e.type != mouse::NativeEvent::CaptureLost) {
    // Five-button state (`buttons` carries back/forward) and fractional wheel deltas, exactly as planned.
    static const char* const kNames[5] = {"left", "middle", "right", "back", "forward"};
    if (press && (e.button < 0 || e.button > 4)) throw std::invalid_argument("invalid-input");
    auto params = CefDictionaryValue::Create();
    params->SetString("type", e.type == mouse::NativeEvent::Move ? "mouseMoved" : e.type == mouse::NativeEvent::Down ? "mousePressed"
      : e.type == mouse::NativeEvent::Up ? "mouseReleased" : "mouseWheel");
    params->SetDouble("x", e.x); params->SetDouble("y", e.y);
    params->SetString("button", press ? kNames[e.button] : "none"); params->SetInt("buttons", static_cast<int>(e.buttons)); params->SetInt("clickCount", press ? 1 : 0);
    params->SetInt("modifiers", (e.flags & mouse::kAlt ? 1 : 0) | (e.flags & mouse::kControl ? 2 : 0) | (e.flags & mouse::kCommand ? 4 : 0) | (e.flags & mouse::kShift ? 8 : 0));
    if (e.type == mouse::NativeEvent::Wheel) { params->SetDouble("deltaX", e.dx); params->SetDouble("deltaY", e.dy); } // DOM sign convention
    if (!host->ExecuteDevToolsMethod(0, "Input.dispatchMouseEvent", params)) throw std::invalid_argument("mouse-sink-unavailable");
    if (press && transition) transition();
    return;
  }
  CefMouseEvent m; m.x = e.x; m.y = e.y; m.modifiers = e.flags;
  switch (e.type) {
    case mouse::NativeEvent::Move: host->SendMouseMoveEvent(m, e.leave); return;
    // Integral deltas only on this route (the policy plans fractional ones through DevTools). CEF: positive = wheel forward.
    case mouse::NativeEvent::Wheel: host->SendMouseWheelEvent(m, -static_cast<int>(e.dx), -static_cast<int>(e.dy)); return;
    case mouse::NativeEvent::CaptureLost: host->SendCaptureLostEvent(); return;
    case mouse::NativeEvent::Down: case mouse::NativeEvent::Up: break;
  }
  if (e.button < 0 || e.button > 2) throw std::invalid_argument("mouse-sink-unavailable"); // back/forward are always DevTools
  host->SendMouseClickEvent(m, e.button == 0 ? MBT_LEFT : e.button == 1 ? MBT_MIDDLE : MBT_RIGHT, e.type == mouse::NativeEvent::Up, 1);
  if (transition) transition();
}
void post(CefRefPtr<CefFrame> frame, const std::string& context, const Json& packet) {
  if (!frame || !frame->IsValid()) return;
  auto message = CefProcessMessage::Create("recorded-input-deliver");
  message->GetArgumentList()->SetString(0, context); message->GetArgumentList()->SetString(1, packet.dump()); frame->SendProcessMessage(PID_RENDERER, message);
}
}
// Installed by native code before any app script. Capture-phase window listeners see trusted input
// first; the arm function and the receipt callback exist only in this closure.
constexpr char kMouseGuard[] = R"JS((function (receipt) {
  'use strict';
  const add = EventTarget.prototype.addEventListener, post = MessagePort.prototype.postMessage, define = Object.defineProperty;
  const Cancel = PointerEvent, dispatch = EventTarget.prototype.dispatchEvent, channel = new MessageChannel();
  let armed = null;
  // A task after the input event's dispatch and default actions; independent of requestAnimationFrame.
  channel.port1.onmessage = message => { const a = armed; if (!a || a.token !== message.data) return; armed = null; receipt(a.token, a.events.some(e => e.defaultPrevented)); };
  const settle = a => {
    while (a.index < a.expect.length && a.expect[a.index].length === 0) a.index++;
    if (a.index >= a.expect.length && !a.posted) { a.posted = true; post.call(channel.port2, a.token); }
  };
  const observe = event => {
    const a = armed; if (!a || !event.isTrusted) return;
    if (a.index < a.expect.length && a.expect[a.index].includes(event.type)) { a.index++; a.events.push(event); }
    if (a.suppress.includes(event.type)) {
      // Cleanup release: no activation reaches the app; an explicit source-tagged cancel does.
      event.stopImmediatePropagation(); event.preventDefault();
      if (event.type === 'pointerup' && event.target) {
        const cancel = new Cancel('pointercancel', { bubbles: true, composed: true, pointerId: event.pointerId, pointerType: event.pointerType, isPrimary: event.isPrimary, clientX: event.clientX, clientY: event.clientY });
        define(cancel, 'recordedInputCancel', { value: true }); dispatch.call(event.target, cancel);
      }
    }
    settle(a);
  };
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu', 'drop', 'dragend'])
    add.call(window, type, observe, { capture: true });
  add.call(window, 'wheel', observe, { capture: true, passive: true });
  return function arm(token, expect, suppress) {
    // An abandoned plan disarms only its own token: a stale guard must never suppress later live input.
    if (expect === null) { if (armed && armed.token === token) armed = null; return; }
    armed = { token, expect, suppress, index: 0, events: [], posted: false }; settle(armed);
  };
}))JS";
void injectReplayMouse(CefRefPtr<CefBrowser> browser, const mouse::NativeEvent& e, const std::function<void()>& transition) { injectMouse(browser, e, transition); }
struct BrowserBridge::Impl : public std::enable_shared_from_this<Impl> {
  std::function<void()> mouseTransition;
  struct Scope {
    CefRefPtr<CefFrame> frame;
    std::string key, url;
    uint64_t generation = 0, rendererSerial = 0;
    bool retired = false, alive = true, leaseSeen = false;
    Json permit;
    std::optional<DocumentGrant> grant;
    std::map<uint64_t, bool> operations; // exact cleanup requests may survive data retirement
    std::set<std::string> mouseTracks;      // admitted mouse tracks of this scope's adoption
    std::map<uint64_t, Json> mouseEvents;   // forwarded recorded pointer per pending consume operation
    std::set<uint64_t> releaseOps;          // pending release controls: the native gate ends with them
  };
  // One outstanding native transaction per association: [0] data, [1] reserved cancellation.
  // Consumer: runtime request (reply). Blur: native focus/capture loss. Takeover: cancel the app's live hold
  // before the adoption is forwarded (`deferred`). Lost: native-owned cleanup after the core lane is gone.
  struct MouseTx {
    enum Kind { Consumer, Blur, Takeover, Lost } kind = Consumer;
    std::string scope; uint64_t seq = 0, op = 0, token = 0; mouse::Plan plan; bool armed = false, release = false, resynced = false; Json deferred;
    bool native() const { return kind != Consumer; }
  };
  Session session;
  std::shared_ptr<DocumentAuthority> authority;
  CefRefPtr<CefBrowser> browser;
  std::map<std::string, Scope> scopes;
  std::function<Json()> modes;
  std::function<bool(int&, int&)> mouseView;
  mouse::Policy mouse;
  std::string mouseScope;
  std::optional<MouseTx> mouseTx[2];
  uint64_t mouseToken = 0;
  uint64_t generation = 0, rendererSerial = 0;
  std::string observedFrame;
  bool closed = false;
  Impl(Json boot, std::function<Json()> available, std::function<bool(int&, int&)> view) : session(boot), modes(std::move(available)), mouseView(std::move(view)) {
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
    retire(s); s.alive = false; mouseAbandon(s.key);
    if (s.grant) authority->contextLost(s.grant->browser, s.grant->frame, true, s.grant->generation, s.grant->nonce);
    session.publish({{"type", "lost"}, {"context", s.key}, {"reason", reason}}); s.frame = nullptr;
  }
  void forget(const std::string& id) {
    auto found = scopes.find(id); if (found == scopes.end()) return;
    retire(found->second); mouseAbandon(id);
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
  void mouseReply(const std::string& id, uint64_t seq, const char* slot, const Json& fields) {
    auto found = scopes.find(id); if (found == scopes.end()) return;
    Json packet = {{"version", 1}, {"type", "mouse"}, {"seq", seq}, {"slot", slot}};
    for (auto& [k, v] : fields.items()) packet[k] = v;
    post(found->second.frame, id, packet);
  }
  /** Native-owned release when the consumer cannot (lost renderer, close): no activation possible without a document. */
  void mouseAbandon(const std::string& id, bool keepResync = false) {
    if (mouseScope != id) return;
    mouseTx[0].reset(); mouseTx[1].reset(); (void)mouse.release();
    // After an ordinary release the document stays the addressee of neutral live evidence.
    if (!keepResync || !mouse.awaitingResync()) mouseScope.clear();
  }
  /** Without the core lane a document is still reachable for native cleanup while its frame is alive. */
  bool reachable(const Scope& s) const {
    return !closed && browser && s.alive && s.frame && s.frame->IsValid() && s.frame->IsMain() && browser->GetMainFrame()
      && s.frame->GetIdentifier() == browser->GetMainFrame()->GetIdentifier();
  }
  void mouseFailed(const std::string& id, int slot, const MouseTx& tx, const char* code) {
    if (tx.kind == MouseTx::Consumer) mouseReply(id, tx.seq, slot ? "cancel" : "data", {{"error", code}});
    else if (tx.kind == MouseTx::Takeover) {
      // The app's live hold could not be verifiably cancelled: refuse the adoption. Live stays muted until neutral.
      if (session.pending(tx.op)) { session.finish(tx.op); session.publish({{"type", "reply"}, {"context", id}, {"id", tx.op}, {"error", "cleanup-unverified"}}); }
      mouseAbandon(id, true);
    }
    // Lost: unverifiable cleanup keeps the fail-closed quarantine (live input stays muted).
  }
  void mouseStart(const std::string& id, Scope& s, int slot, MouseTx tx) {
    if (tx.plan.empty()) {
      if (tx.kind == MouseTx::Consumer) mouseReply(id, tx.seq, slot ? "cancel" : "data", {{"ok", true}, {"dispatched", 0}, {"prevented", false}, {"resynced", tx.resynced}});
      else if (tx.kind == MouseTx::Blur) post(s.frame, id, {{"version", 1}, {"type", "mouse-cancelled"}, {"reason", "blur"}});
      return;
    }
    tx.token = ++mouseToken; tx.scope = id;
    // Arm the private document guard first; native input is sent only after it confirms (no IPC ordering guess).
    auto message = CefProcessMessage::Create("recorded-input-mouse"); message->GetArgumentList()->SetString(0, id);
    message->GetArgumentList()->SetString(1, tx.plan.guard(tx.token).dump());
    const bool takeover = tx.kind == MouseTx::Takeover; const uint64_t token = tx.token;
    mouseTx[slot] = std::move(tx);
    if (s.frame && s.frame->IsValid()) s.frame->SendProcessMessage(PID_RENDERER, message);
    // A takeover has its own deadline: an unconfirmed guard must not keep the gate (and live input muted) forever.
    if (takeover) CefPostDelayedTask(TID_UI, new Task([weak = weak_from_this(), id, token] { if (const auto p = weak.lock()) p->mouseTakeoverExpired(id, token); }), takeoverDeadlineMs);
  }
  int64_t takeoverDeadlineMs = 5000;
  /** The takeover's adopt operation was cancelled or timed out: abandon it, keep live resync. Late receipts miss by token. */
  void mouseTakeoverAbandon(const std::string& id, bool expired) {
    if (!mouseTx[1] || mouseTx[1]->scope != id || mouseTx[1]->kind != MouseTx::Takeover) return;
    auto tx = std::move(*mouseTx[1]); mouseTx[1].reset();
    if (auto found = scopes.find(id); found != scopes.end() && found->second.frame && found->second.frame->IsValid()) {
      auto message = CefProcessMessage::Create("recorded-input-mouse"); message->GetArgumentList()->SetString(0, id);
      message->GetArgumentList()->SetString(1, Json{{"token", tx.token}, {"disarm", true}}.dump()); found->second.frame->SendProcessMessage(PID_RENDERER, message);
    }
    if (expired) mouseFailed(id, 1, tx, "cleanup-unverified"); else mouseAbandon(id, true);
  }
  void mouseTakeoverExpired(const std::string& id, uint64_t token) {
    if (!closed && mouseTx[1] && mouseTx[1]->scope == id && mouseTx[1]->token == token) mouseTakeoverAbandon(id, true);
  }
  void mouseRequest(const std::string& id, Scope& s, const Json& packet) {
    const std::string slotName = packet.at("slot"); const uint64_t seq = packet.at("seq");
    const int slot = slotName == "data" ? 0 : slotName == "cancel" ? 1 : -1;
    if (slot < 0) throw std::invalid_argument("native-response");
    auto refuse = [&](const char* code) { mouseReply(id, seq, slotName.c_str(), {{"error", code}}); };
    if (mouseTx[slot]) return refuse("mouse-busy");
    if (mouseScope != id || !current(s, slot == 1)) return refuse("consumer-retired");
    MouseTx tx; tx.seq = seq;
    try {
      if (slot == 0) {
        for (const auto& [op, event] : s.mouseEvents) if (session.pending(op) && s.operations.contains(op)) { tx.op = op; break; }
        if (!tx.op) return refuse("mouse-unassociated");
        int w = 0, h = 0; if (!mouseView || !mouseView(w, h)) return refuse("mapping-unavailable");
        tx.plan = packet.contains("effect") ? mouse.action(s.mouseEvents.at(tx.op), packet.at("effect"), w, h) : mouse.cancel();
      } else {
        bool pending = false; for (const auto& [op, cleanup] : s.operations) pending |= session.pending(op);
        if (!pending) return refuse("mouse-unassociated");
        if (packet.value("release", false)) { auto r = mouse.release(); tx.plan = std::move(r.cancel); tx.release = true; tx.resynced = r.resynced; }
        else tx.plan = mouse.cancel();
      }
    } catch (const std::invalid_argument& e) { return refuse(e.what()); }
    mouseStart(id, s, slot, std::move(tx));
  }
  int mouseSlot(const std::string& id, uint64_t token) {
    for (int i = 0; i < 2; ++i) if (mouseTx[i] && mouseTx[i]->scope == id && mouseTx[i]->token == token) return i;
    return -1;
  }
  void mouseArmed(const std::string& id, Scope& s, uint64_t token) {
    const int slot = mouseSlot(id, token); if (slot < 0 || mouseTx[slot]->armed) return;
    auto& tx = *mouseTx[slot];
    // Data input needs the exact current document; cancellation may finish on a retired one, and
    // native-owned cleanup after core loss needs only the live document.
    const bool ok = tx.kind == MouseTx::Lost ? reachable(s) : current(s, slot == 1 || tx.native()) && (slot != 0 || session.pending(tx.op));
    if (!ok) { auto failed = std::move(tx); mouseTx[slot].reset(); mouseFailed(id, slot, failed, "consumer-retired"); return; }
    tx.armed = true;
    try { for (const auto& e : tx.plan.events) injectMouse(browser, e, mouseTransition); }
    catch (const std::invalid_argument& e) { auto failed = std::move(tx); mouseTx[slot].reset(); mouseFailed(id, slot, failed, e.what()); }
  }
  void mouseDone(const std::string& id, Scope& s, const Json& receipt) {
    const int slot = mouseSlot(id, receipt.at("token").get<uint64_t>()); if (slot < 0 || !mouseTx[slot]->armed) return;
    auto tx = std::move(*mouseTx[slot]); mouseTx[slot].reset();
    switch (tx.kind) {
      case MouseTx::Blur: post(s.frame, id, {{"version", 1}, {"type", "mouse-cancelled"}, {"reason", "blur"}}); return;
      case MouseTx::Lost: mouseAbandon(id, true); return; // verified neutral: end ownership, live returns after resync
      case MouseTx::Takeover:
        // The app's live hold is cancelled; only now does the renderer see the adoption.
        if (!session.pending(tx.op) || !current(s)) return mouseFailed(id, slot, tx, "consumer-retired");
        s.operations.emplace(tx.op, false);
        post(s.frame, id, {{"version", 1}, {"type", "request"}, {"id", tx.op}, {"request", tx.deferred}}); return;
      case MouseTx::Consumer: break;
    }
    mouseReply(id, tx.seq, slot ? "cancel" : "data", {{"ok", true}, {"dispatched", tx.plan.events.size()}, {"prevented", receipt.value("prevented", false)}, {"resynced", tx.resynced}});
  }
  /** Core/native lane lost while replay owns the pointer: bounded native cleanup independent of that lane. */
  void mouseLost() {
    if (!mouse.gated()) return;
    auto found = scopes.find(mouseScope);
    if (found == scopes.end() || !reachable(found->second)) { mouseAbandon(mouseScope); return; } // no document: nothing to activate
    mouseTx[0].reset();
    if (mouseTx[1]) { mouseTx[1]->kind = MouseTx::Lost; mouseTx[1]->deferred = nullptr; return; } // in-flight cleanup finishes natively
    MouseTx tx; tx.kind = MouseTx::Lost; tx.plan = mouse.cancel();
    if (tx.plan.empty()) { mouseAbandon(mouseScope, true); return; }
    mouseStart(found->first, found->second, 1, std::move(tx));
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
        const auto operation = packet.at("id").get<uint64_t>(); s.operations.erase(operation); s.mouseEvents.erase(operation);
        if (mouseTx[0] && mouseTx[0]->scope == id && mouseTx[0]->op == operation) mouseTx[0].reset();
        if (mouseTx[1] && mouseTx[1]->scope == id && mouseTx[1]->kind == MouseTx::Takeover && mouseTx[1]->op == operation) mouseTakeoverAbandon(id, false);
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
      if (request.value("role", "") == "adopt") {
        s.leaseSeen = true;
        std::set<std::string> mouseTracks;
        if (request.contains("trackDescriptors") && request.at("trackDescriptors").is_array())
          for (const auto& t : request.at("trackDescriptors")) if (t.value("kind", "") == "mouse") mouseTracks.insert(t.at("trackId").get<std::string>());
        if (!mouseTracks.empty()) {
          // Gate native live input synchronously BEFORE the renderer sees the adoption.
          if (!mouseView || mouse.gated()) { session.finish(operation); session.publish({{"type", "reply"}, {"context", id}, {"id", operation}, {"error", mouseView ? "source-busy" : "kind-unavailable"}}); return; }
          mouse.acquire(); mouseScope = id;
          // A live press the app already received is cancelled natively before the renderer sees the adoption.
          if (auto take = mouse.takeover(); !take.empty()) {
            s.mouseTracks = std::move(mouseTracks); s.mouseEvents.clear();
            MouseTx tx; tx.kind = MouseTx::Takeover; tx.op = operation; tx.plan = std::move(take); tx.deferred = request;
            mouseTx[0].reset(); mouseTx[1].reset(); mouseStart(id, s, 1, std::move(tx)); return;
          }
        }
        s.mouseTracks = std::move(mouseTracks); s.mouseEvents.clear();
      }
      if (request.value("role", "") == "consume" && request.contains("event") && s.mouseTracks.contains(request.at("event").value("trackId", ""))
          && request.at("event").at("data").value("type", "") == "pointer") s.mouseEvents.emplace(operation, request.at("event").at("data"));
      if (request.value("role", "") == "control" && request.value("action", "") == "release") s.releaseOps.insert(operation);
      s.operations.emplace(operation, cleanup);
      post(s.frame, id, {{"version", 1}, {"type", "request"}, {"id", operation}, {"request", request}});
    } catch (...) { session.fail(); }
  }
};
std::shared_ptr<BrowserBridge> BrowserBridge::create(Json bootstrap, std::function<Json()> modes, std::function<bool(int&, int&)> mouseView) {
  try {
    if (!bootstrap.is_object()) return {};
    auto p = std::make_shared<Impl>(std::move(bootstrap), std::move(modes), std::move(mouseView)); std::weak_ptr<Impl> weak = p;
    p->authority->onRetire = [weak](const DocumentGrant& grant) {
      if (const auto p = weak.lock()) for (auto& [id, s] : p->scopes) if (s.grant && s.grant->generation == grant.generation && s.grant->nonce == grant.nonce) p->retire(s);
    };
    p->session.onPacket = [weak](Json packet) {
      if (!CefPostTask(TID_UI, new Task([weak, packet = std::move(packet)]() mutable {
        if (const auto p = weak.lock()) { if (!p->closed && p->session.active()) p->core(std::move(packet)); p->session.dispatched(); }
      }))) if (const auto p = weak.lock()) p->session.fail();
    };
    // Native cleanup is armed BEFORE the documents learn they are retired (renderer messages stay ordered).
    p->session.onLost = [weak] { CefPostTask(TID_UI, new Task([weak] { if (const auto p = weak.lock()) { p->mouseLost(); p->retireCurrent(); p->authority->retire(); } })); };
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
  p_->retireCurrent(); p_->mouseAbandon(p_->mouseScope); if (p_->browser) p_->authority->close(p_->browser->GetIdentifier()); p_->closed = true; p_->session.close(); p_->scopes.clear(); p_->browser = nullptr;
}
bool BrowserBridge::liveMouse(const mouse::LiveInput& input) {
  bool neutral = false; const bool deliver = p_->mouse.live(input, &neutral);
  if (neutral) {
    if (auto found = p_->scopes.find(p_->mouseScope); found != p_->scopes.end()) post(found->second.frame, found->first, {{"version", 1}, {"type", "mouse-live"}, {"neutral", true}});
    if (!p_->mouse.gated()) p_->mouseScope.clear();
  }
  return deliver;
}
void BrowserBridge::onMouseTransition(std::function<void()> transition) { p_->mouseTransition = std::move(transition); }
void BrowserBridge::setTakeoverDeadline(int64_t ms) { p_->takeoverDeadlineMs = ms; }
void BrowserBridge::mouseFocusLost() {
  if (!p_->mouse.gated()) return;
  auto found = p_->scopes.find(p_->mouseScope); if (found == p_->scopes.end()) return;
  if (p_->mouseTx[0] && !p_->mouseTx[0]->native()) p_->mouseReply(found->first, p_->mouseTx[0]->seq, "data", {{"error", "focus-lost"}});
  if (p_->mouseTx[1]) {
    // A takeover is already cancelling natively and the runtime has not seen this adoption yet.
    if (p_->mouseTx[1]->kind != Impl::MouseTx::Takeover) post(found->second.frame, found->first, {{"version", 1}, {"type", "mouse-cancelled"}, {"reason", "blur"}});
    return;
  }
  Impl::MouseTx tx; tx.kind = Impl::MouseTx::Blur; tx.plan = p_->mouse.cancel(); p_->mouseTx[0].reset();
  p_->mouseStart(found->first, found->second, 1, std::move(tx));
}
bool BrowserBridge::message(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message) {
  const auto name = message->GetName().ToString();
  if (name != "recorded-input-created" && name != "recorded-input-released" && name != "recorded-input-packet"
      && name != "recorded-input-mouse-armed" && name != "recorded-input-mouse-done") return false;
  const bool guardReceipt = name == "recorded-input-mouse-armed" || name == "recorded-input-mouse-done";
  if (p_->closed || !p_->session.active() && !guardReceipt || source != PID_RENDERER || !browser || !p_->browser || browser->GetIdentifier() != p_->browser->GetIdentifier()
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
    if (name == "recorded-input-mouse-armed" || name == "recorded-input-mouse-done") {
      const std::string text = args->GetString(3).ToString(); if (text.empty() || text.size() > 256) return true;
      auto receipt = parseLaneJson(text); if (!receipt.is_object() || !receipt.contains("token") || !receipt.at("token").is_number_unsigned()) return true;
      if (name == "recorded-input-mouse-armed") p_->mouseArmed(id, s, receipt.at("token").get<uint64_t>()); else p_->mouseDone(id, s, receipt);
      return true;
    }
    const std::string text = args->GetString(3).ToString(); if (text.empty() || text.size() > kResponseBytes) throw std::invalid_argument("native-response-bound");
    auto packet = parseLaneJson(text); if (!packet.is_object() || packet.value("version", 0) != 1) throw std::invalid_argument("native-response");
    const auto type = packet.value("type", "");
    if (type == "ready" || type == "support") {
      if (!p_->current(s)) return true;
      packet["supported"] = p_->support(packet.at("supported"));
      // State-record support is the runtime's explicit claim; only the exact value 1 crosses the lane.
      if (packet.contains("stateRecords") && packet.at("stateRecords") != 1) packet.erase("stateRecords");
    } else if (type == "mouse") { p_->mouseRequest(id, s, packet); return true; }
    else if (type == "reply") {
      const auto operation = packet.at("id").get<uint64_t>(); const auto pending = s.operations.find(operation);
      if (pending == s.operations.end() || !p_->current(s, pending->second) || !p_->session.pending(operation)) return true;
      // An applied mouse receipt cannot precede its native dispatch receipt.
      if (p_->mouseTx[0] && p_->mouseTx[0]->scope == id && p_->mouseTx[0]->op == operation) throw std::invalid_argument("mouse-receipt-early");
      s.operations.erase(pending); s.mouseEvents.erase(operation); p_->session.finish(operation);
      // A finished release ends replay ownership even when the kind adapter dispatched nothing natively.
      if (s.releaseOps.erase(operation) && p_->mouseScope == id && !p_->mouseTx[0] && !p_->mouseTx[1]) p_->mouseAbandon(id, true);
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
void RendererBridge::installGuard() {
  if (released_ || !context_ || !context_->IsValid() || guardArm_) return;
  CefRefPtr<CefV8Value> factory; CefRefPtr<CefV8Exception> error;
  if (!context_->Eval(kMouseGuard, "", 0, factory, error) || !factory || !factory->IsFunction()) return;
  auto receipt = CefV8Value::CreateFunction("recordedInputMouseReceipt", this);
  auto arm = factory->ExecuteFunctionWithContext(context_, nullptr, {receipt});
  if (arm && arm->IsFunction()) guardArm_ = arm;
}
void RendererBridge::deliver(const std::string& text) {
  if (released_ || !context_ || !context_->IsValid()) return;
  if (!listener_) { if (pendingBind_.empty() && text.size() <= kResponseBytes) pendingBind_ = text; else send("recorded-input-packet", R"({"version":1,"type":"fault","error":"native-listener-unavailable"})"); return; }
  if (!context_->Enter()) return;
  listener_->ExecuteFunctionWithContext(context_, nullptr, {CefV8Value::CreateString(text)}); context_->Exit();
}
void RendererBridge::release(const char* reason) {
  if (released_) return;
  if (bound_) deliver(R"({"version":1,"type":"retire"})");
  send("recorded-input-released", reason); released_ = true; listener_ = nullptr; guardArm_ = nullptr; context_ = nullptr; frame_ = nullptr; pendingBind_.clear();
}
bool RendererBridge::message(CefRefPtr<CefProcessMessage> message) {
  const auto name = message->GetName().ToString();
  if (name == "recorded-input-register") { if (!released_) registerPage(); return true; }
  if (name == "recorded-input-mouse") {
    const auto args = message->GetArgumentList();
    if (args->GetSize() != 2 || args->GetType(0) != VTYPE_STRING || args->GetType(1) != VTYPE_STRING || args->GetString(0).ToString() != key_) return false;
    try {
      const auto text = args->GetString(1).ToString(); if (text.size() > kResponseBytes) throw std::invalid_argument("native-bound");
      const auto guard = parseLaneJson(text); const auto token = guard.at("token").get<uint64_t>();
      if (released_ || !guardArm_ || !context_ || !context_->IsValid() || !context_->Enter()) return true; // never confirms: input is not sent
      if (guard.value("disarm", false)) { // token-bound, no receipt
        guardArm_->ExecuteFunctionWithContext(context_, nullptr, {CefV8Value::CreateDouble(static_cast<double>(token)), CefV8Value::CreateNull(), CefV8Value::CreateNull()});
        context_->Exit(); return true;
      }
      CefRefPtr<CefV8Value> expect = CefV8Value::CreateArray(static_cast<int>(guard.at("expect").size())), suppress = CefV8Value::CreateArray(static_cast<int>(guard.at("suppress").size()));
      int i = 0; for (const auto& types : guard.at("expect")) {
        auto list = CefV8Value::CreateArray(static_cast<int>(types.size())); int j = 0;
        for (const auto& t : types) list->SetValue(j++, CefV8Value::CreateString(t.get<std::string>()));
        expect->SetValue(i++, list);
      }
      i = 0; for (const auto& t : guard.at("suppress")) suppress->SetValue(i++, CefV8Value::CreateString(t.get<std::string>()));
      guardArm_->ExecuteFunctionWithContext(context_, nullptr, {CefV8Value::CreateDouble(static_cast<double>(token)), expect, suppress});
      context_->Exit();
      send("recorded-input-mouse-armed", Json{{"token", token}}.dump());
    } catch (...) { release("renderer-protocol"); }
    return true;
  }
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
    if (type == "mouse") { if (packet.value("slot", "") == "data") mouseData_ = false; else mouseCancel_ = false; }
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
    if (name == "recordedInputMouseReceipt") {
      if (args.size() == 2 && args[0]->IsDouble() && args[1]->IsBool() && args[0]->GetDoubleValue() >= 1 && args[0]->GetDoubleValue() <= 9007199254740991.0)
        send("recorded-input-mouse-done", Json{{"token", static_cast<uint64_t>(args[0]->GetDoubleValue())}, {"prevented", args[1]->GetBoolValue()}}.dump());
      return true;
    }
    if (name == "recordedInputListen" && args.size() == 1 && args[0]->IsFunction() && !listener_) {
      listener_ = args[0]; result = CefV8Value::CreateBool(true);
      if (!pendingBind_.empty()) { auto text = std::move(pendingBind_); pendingBind_.clear(); deliver(text); }
    } else if (name == "recordedInputSend" && bound_ && args.size() == 1 && args[0]->IsString()) {
      const auto text = args[0]->GetStringValue().ToString();
      if (text.empty() || text.size() > kResponseBytes) return true;
      const auto packet = parseLaneJson(text); const std::string type = packet.value("type", "");
      if (packet.value("version", 0) != 1 || (type != "ready" && type != "support" && type != "reply" && type != "resync" && type != "fault" && type != "mouse")) return true;
      if (type == "mouse") {
        // One data and one reserved cancellation association; the browser binds each to an exact operation.
        const std::string slot = packet.value("slot", ""); bool& busy = slot == "data" ? mouseData_ : mouseCancel_;
        if ((slot != "data" && slot != "cancel") || busy || !packet.contains("seq") || !packet["seq"].is_number_unsigned()) return true;
        busy = true;
      }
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
