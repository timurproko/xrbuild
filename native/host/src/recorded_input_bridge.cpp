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
static_assert(keyboard::kShift == flagOf(EVENTFLAG_SHIFT_DOWN) && keyboard::kControl == flagOf(EVENTFLAG_CONTROL_DOWN) && keyboard::kAlt == flagOf(EVENTFLAG_ALT_DOWN)
  && keyboard::kCommand == flagOf(EVENTFLAG_COMMAND_DOWN) && keyboard::kCapsLock == flagOf(EVENTFLAG_CAPS_LOCK_ON) && keyboard::kKeyPad == flagOf(EVENTFLAG_IS_KEY_PAD)
  && keyboard::kIsLeft == flagOf(EVENTFLAG_IS_LEFT) && keyboard::kIsRight == flagOf(EVENTFLAG_IS_RIGHT) && keyboard::kIsRepeat == flagOf(EVENTFLAG_IS_REPEAT), "CEF key flags");
static_assert(mouse::kShift == flagOf(EVENTFLAG_SHIFT_DOWN) && mouse::kControl == flagOf(EVENTFLAG_CONTROL_DOWN) && mouse::kAlt == flagOf(EVENTFLAG_ALT_DOWN)
  && mouse::kCommand == flagOf(EVENTFLAG_COMMAND_DOWN) && mouse::kCapsLock == flagOf(EVENTFLAG_CAPS_LOCK_ON) && mouse::kLeft == flagOf(EVENTFLAG_LEFT_MOUSE_BUTTON)
  && mouse::kMiddle == flagOf(EVENTFLAG_MIDDLE_MOUSE_BUTTON) && mouse::kRight == flagOf(EVENTFLAG_RIGHT_MOUSE_BUTTON), "CEF event flags");
// Real native CEF input for the leased app surface. Back/forward use the CEF DevTools input
// dispatcher (five-button support); never an untrusted DOM dispatchEvent fallback or OS injection.
void injectMouse(CefRefPtr<CefBrowser> browser, const mouse::NativeEvent& e) {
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
}
// Managed native kinds in lane order (renderer side: the same names as the browser's lanes).
constexpr const char* kKinds[] = {"mouse", "keyboard"};
int kindOf(const std::string& value, const std::string& prefix = "") {
  for (int i = 0; i < static_cast<int>(std::size(kKinds)); ++i) if (value == prefix + kKinds[i]) return i;
  return -1;
}
// Real native CEF key and IME input for the leased app surface: the same entry points as live presenter input.
void injectKeyboard(CefRefPtr<CefBrowser> browser, const keyboard::NativeEvent& e) {
  auto host = browser ? browser->GetHost() : nullptr; if (!host) throw std::invalid_argument("consumer-retired");
  switch (e.type) {
    case keyboard::NativeEvent::KeyDown: case keyboard::NativeEvent::KeyUp: case keyboard::NativeEvent::Char: {
      CefKeyEvent k; k.type = e.type == keyboard::NativeEvent::KeyDown ? KEYEVENT_RAWKEYDOWN : e.type == keyboard::NativeEvent::KeyUp ? KEYEVENT_KEYUP : KEYEVENT_CHAR;
      k.windows_key_code = e.vk; k.native_key_code = e.scan; k.modifiers = e.flags; k.is_system_key = e.system;
      host->SendKeyEvent(k); return;
    }
    case keyboard::NativeEvent::ImeSet: {
      CefCompositionUnderline line; line.range = CefRange(0, static_cast<uint32_t>(e.text.size())); line.style = CEF_CUS_SOLID;
      const auto end = static_cast<uint32_t>(e.text.size());
      host->ImeSetComposition(e.text, {line}, CefRange::InvalidRange(), CefRange(end, end)); return;
    }
    case keyboard::NativeEvent::ImeCommit: host->ImeCommitText(e.text, CefRange::InvalidRange(), 0); return;
    case keyboard::NativeEvent::ImeCancel: host->ImeCancelComposition(); return;
  }
}
void post(CefRefPtr<CefFrame> frame, const std::string& context, const Json& packet) {
  if (!frame || !frame->IsValid()) return;
  auto message = CefProcessMessage::Create("recorded-input-deliver");
  message->GetArgumentList()->SetString(0, context); message->GetArgumentList()->SetString(1, packet.dump()); frame->SendProcessMessage(PID_RENDERER, message);
}
}
// Installed by native code before any app script. Capture-phase window listeners see trusted input
// first; the arm function and the receipt callback exist only in this closure. Each managed kind has its own armed plan.
constexpr char kInputGuard[] = R"JS((function (receipt) {
  'use strict';
  const add = EventTarget.prototype.addEventListener, post = MessagePort.prototype.postMessage, define = Object.defineProperty;
  const Cancel = PointerEvent, dispatch = EventTarget.prototype.dispatchEvent, channel = new MessageChannel(), stringify = JSON.stringify;
  const getter = (proto, name) => Object.getOwnPropertyDescriptor(proto, name).get;
  const activeOf = getter(Document.prototype, 'activeElement'), editableOf = getter(HTMLElement.prototype, 'isContentEditable');
  const Input = HTMLInputElement, Area = HTMLTextAreaElement, Html = HTMLElement, readOnlyOf = getter(Input.prototype, 'readOnly'), areaReadOnlyOf = getter(Area.prototype, 'readOnly');
  const typeOf = getter(Input.prototype, 'type'), modifierState = KeyboardEvent.prototype.getModifierState, includes = Array.prototype.includes;
  const noText = ['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color', 'hidden'];
  const armed = { mouse: null, keyboard: null };
  // Bounded observed key facts for the native layout check: [type, code, key, location, repeat, modifier bits, prevented].
  const facts = keys => {
    const text = stringify(keys.slice(0, 8).map(e => [e.type, e.code, e.key, e.location, e.repeat ? 1 : 0,
      (e.shiftKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.altKey ? 4 : 0) | (e.metaKey ? 8 : 0) | (modifierState.call(e, 'CapsLock') ? 16 : 0), e.defaultPrevented ? 1 : 0]));
    return text.length <= 3000 ? text : '[]';
  };
  // A task after the input event's dispatch and default actions; independent of requestAnimationFrame.
  channel.port1.onmessage = message => {
    const kind = message.data[0], a = armed[kind]; if (!a || a.token !== message.data[1]) return;
    armed[kind] = null; receipt(kind, a.token, a.events.some(e => e.defaultPrevented), kind === 'keyboard' ? facts(a.keys) : '');
  };
  const settle = (kind, a) => {
    while (a.index < a.expect.length && a.expect[a.index].length === 0) a.index++;
    if (a.index >= a.expect.length && !a.posted) { a.posted = true; post.call(channel.port2, [kind, a.token]); }
  };
  const observe = event => {
    const a = armed.mouse; if (!a || !event.isTrusted) return;
    if (a.index < a.expect.length && a.expect[a.index].includes(event.type)) { a.index++; a.events.push(event); }
    if (a.suppress.includes(event.type)) {
      // Cleanup release: no activation reaches the app; an explicit source-tagged cancel does.
      event.stopImmediatePropagation(); event.preventDefault();
      if (event.type === 'pointerup' && event.target) {
        const cancel = new Cancel('pointercancel', { bubbles: true, composed: true, pointerId: event.pointerId, pointerType: event.pointerType, isPrimary: event.isPrimary, clientX: event.clientX, clientY: event.clientY });
        define(cancel, 'recordedInputCancel', { value: true }); dispatch.call(event.target, cancel);
      }
    }
    settle('mouse', a);
  };
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu', 'drop', 'dragend'])
    add.call(window, type, observe, { capture: true });
  add.call(window, 'wheel', observe, { capture: true, passive: true });
  const observeKey = event => {
    const a = armed.keyboard; if (!a || !event.isTrusted) return;
    const type = event.type;
    if (includes.call(a.suppress, type)) {
      // Cleanup keyups reach the app (its key state must not stick), tagged and default-cancelled: no Space/Enter activation.
      // Anything else a cleanup key causes is stopped; composition removal still informs the app.
      if (type === 'keyup') { define(event, 'recordedInputCancel', { value: true }); event.preventDefault(); }
      else if (!String(event.inputType || '').includes('Composition')) { event.stopImmediatePropagation(); event.preventDefault(); }
    }
    if (a.index < a.expect.length && includes.call(a.expect[a.index], type)) {
      a.index++; a.events.push(event); if (type === 'keydown' || type === 'keyup') a.keys.push(event);
    }
    settle('keyboard', a);
  };
  for (const type of ['keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend'])
    add.call(window, type, observeKey, { capture: true });
  const editable = () => {
    const el = activeOf.call(document); if (!el) return false;
    if (el instanceof Area) return !areaReadOnlyOf.call(el);
    if (el instanceof Input) return !readOnlyOf.call(el) && !includes.call(noText, typeOf.call(el));
    return el instanceof Html && editableOf.call(el);
  };
  return function arm(kind, token, expect, suppress, needs) {
    if (!(kind in armed)) return false;
    // An abandoned plan disarms only its own token: a stale guard must never suppress later live input.
    if (expect === null) { if (armed[kind] && armed[kind].token === token) armed[kind] = null; return true; }
    if (needs && needs.length) {
      // IME input is observable only in a focused editable target. Data without one is refused, never timed out;
      // cleanup without one has nothing to observe (blur already ended the document's composition).
      const ok = editable();
      for (let i = 0; i < needs.length; i++) if (needs[i] && !ok) { if (!suppress.length) return false; expect[i] = []; }
    }
    armed[kind] = { token, expect, suppress, index: 0, events: [], keys: [], posted: false }; settle(kind, armed[kind]); return true;
  };
}))JS";
struct BrowserBridge::Impl : public std::enable_shared_from_this<Impl> {
  enum Index { kMouse = 0, kKeyboard = 1, kKinds = 2 };
  struct Scope {
    CefRefPtr<CefFrame> frame;
    std::string key, url;
    uint64_t generation = 0, rendererSerial = 0;
    bool retired = false, alive = true, leaseSeen = false;
    Json permit;
    std::optional<DocumentGrant> grant;
    std::map<uint64_t, bool> operations;  // exact cleanup requests may survive data retirement
    std::set<std::string> tracks[kKinds];     // admitted tracks of this scope's adoption, per managed native kind
    std::map<uint64_t, Json> events[kKinds];  // forwarded recorded record per pending consume operation, per kind
    std::set<uint64_t> releaseOps;            // pending release controls: the native gate ends with them
  };
  // One outstanding native transaction per association and kind: [0] data, [1] reserved cancellation.
  // Consumer: runtime request (reply). Blur: native focus/capture loss. Takeover: cancel the app's live hold
  // before the adoption is forwarded (`deferred`). Lost: native-owned cleanup after the core lane is gone.
  struct Tx {
    enum Kind { Consumer, Blur, Takeover, Lost } kind = Consumer;
    std::string scope; uint64_t seq = 0, op = 0, token = 0; bool armed = false, release = false, resynced = false; Json deferred;
    bool native() const { return kind != Consumer; }
  };
  /** One managed native kind: its CEF-free policy, the leased document and its two associations. */
  template <class P, class PlanT> struct Lane {
    struct Entry : Tx { PlanT plan; };
    const char* name; Index index; size_t receiptBytes;
    P policy; std::string scope; std::optional<Entry> tx[2]; uint64_t token = 0;
    std::string message(const char* suffix = "") const { return std::string("recorded-input-") + name + suffix; }
  };
  using MouseLane = Lane<mouse::Policy, mouse::Plan>;
  using KeyboardLane = Lane<keyboard::Policy, keyboard::Plan>;
  Session session;
  std::shared_ptr<DocumentAuthority> authority;
  CefRefPtr<CefBrowser> browser;
  std::map<std::string, Scope> scopes;
  std::function<Json()> modes;
  std::function<bool(int&, int&)> mouseView;
  std::function<bool()> keyboardFocus; // live app-window focus; empty means no native keyboard sink
  MouseLane mouse{"mouse", kMouse, 256};
  KeyboardLane keyboard{"keyboard", kKeyboard, 4096};
  bool keyboardOwnsFocus = false; // CEF logical page focus is held by the keyboard lease
  uint64_t generation = 0, rendererSerial = 0;
  std::string observedFrame;
  bool closed = false;
  // A takeover's own confirmation deadline, and the bound on native-owned cleanup after core-lane loss.
  int64_t takeoverDeadlineMs = 5000;
  Impl(Json boot, std::function<Json()> available, std::function<bool(int&, int&)> view, std::function<bool()> focus)
    : session(boot), modes(std::move(available)), mouseView(std::move(view)), keyboardFocus(std::move(focus)) {
    authority = std::make_shared<DocumentAuthority>(boot.at("epoch"), std::vector<Route>{route(boot.at("root"))}, meshpage::randomCredential);
  }
  template <class F> void eachLane(F&& f) { f(mouse); f(keyboard); }
  template <class F> void laneAt(Index index, F&& f) { eachLane([&](auto& lane) { if (lane.index == index) f(lane); }); }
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
  void abandonAll(const std::string& id, bool keepResync = false) { eachLane([&](auto& lane) { abandon(lane, id, keepResync); }); }
  void lost(Scope& s, const std::string& reason = "renderer-lost") {
    retire(s); s.alive = false; abandonAll(s.key);
    if (s.grant) authority->contextLost(s.grant->browser, s.grant->frame, true, s.grant->generation, s.grant->nonce);
    session.publish({{"type", "lost"}, {"context", s.key}, {"reason", reason}}); s.frame = nullptr;
  }
  void forget(const std::string& id) {
    auto found = scopes.find(id); if (found == scopes.end()) return;
    retire(found->second); abandonAll(id);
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
  // ---- Kind-specific parts: availability, which recorded records a data association may carry, the planner and
  // the real CEF sink (sent only after the private guard confirmed it is armed). ----
  bool available(const MouseLane&) const { return static_cast<bool>(mouseView); }
  static bool carries(const MouseLane&, const Json& data) { return data.value("type", "") == "pointer"; }
  const char* plan(MouseLane& lane, const Json& recorded, const Json& packet, mouse::Plan& out) {
    int w = 0, h = 0; if (!mouseView || !mouseView(w, h)) return "mapping-unavailable";
    out = packet.contains("effect") ? lane.policy.action(recorded, packet.at("effect"), w, h) : lane.policy.cancel();
    return nullptr;
  }
  void inject(MouseLane&, const mouse::Plan& plan) { for (const auto& e : plan.events) injectMouse(browser, e); }
  const char* verify(MouseLane&, const MouseLane::Entry&, const Json&) { return nullptr; }
  void released(MouseLane&) {}
  void acquired(MouseLane&) {}
  bool available(const KeyboardLane&) const { return static_cast<bool>(keyboardFocus); }
  static bool carries(const KeyboardLane&, const Json& data) { const auto type = data.value("type", ""); return type == "key" || type == "text"; }
  const char* plan(KeyboardLane& lane, const Json& recorded, const Json& packet, keyboard::Plan& out) {
    out = packet.contains("effect") ? lane.policy.action(recorded, packet.at("effect")) : lane.policy.cancel();
    return nullptr;
  }
  void inject(KeyboardLane&, const keyboard::Plan& plan) { for (const auto& e : plan.events) injectKeyboard(browser, e); }
  const char* verify(KeyboardLane& lane, const KeyboardLane::Entry& tx, const Json& receipt) {
    static std::string code; code = tx.plan.verify(receipt.contains("facts") ? receipt.at("facts") : Json());
    if (!code.empty()) return code.c_str();
    // A consumed keydown: Chromium drops its characters, and so does the plan of its CHAR.
    if (tx.plan.suppress.empty() && !tx.plan.events.empty() && tx.plan.events.back().type == keyboard::NativeEvent::KeyDown && receipt.value("prevented", false)) lane.policy.keyPrevented();
    return nullptr;
  }
  // Logical CEF page focus (never OS focus or window activation): an unfocused off-screen browser drops key events.
  void acquired(KeyboardLane&) { keyboardOwnsFocus = true; if (browser) browser->GetHost()->SetFocus(true); }
  void released(KeyboardLane&) {
    if (!keyboardOwnsFocus) return;
    keyboardOwnsFocus = false; if (browser) browser->GetHost()->SetFocus(keyboardFocus ? keyboardFocus() : true);
  }
  // ---- The shared per-kind lane. ----
  template <class L> void reply(L& lane, const std::string& id, uint64_t seq, const char* slot, const Json& fields) {
    auto found = scopes.find(id); if (found == scopes.end()) return;
    Json packet = {{"version", 1}, {"type", lane.name}, {"seq", seq}, {"slot", slot}};
    for (auto& [k, v] : fields.items()) packet[k] = v;
    post(found->second.frame, id, packet);
  }
  template <class L> void cancelled(L& lane, Scope& s, const std::string& id, const char* reason) {
    post(s.frame, id, {{"version", 1}, {"type", std::string(lane.name) + "-cancelled"}, {"reason", reason}});
  }
  /** Native-owned release when the consumer cannot (lost renderer, close): no activation possible without a document. */
  template <class L> void abandon(L& lane, const std::string& id, bool keepResync = false) {
    if (lane.scope != id) return;
    lane.tx[0].reset(); lane.tx[1].reset(); (void)lane.policy.release(); released(lane);
    // After an ordinary release the document stays the addressee of neutral live evidence.
    if (!keepResync || !lane.policy.awaitingResync()) lane.scope.clear();
  }
  /** Without the core lane a document is still reachable for native cleanup while its frame is alive. */
  bool reachable(const Scope& s) const {
    return !closed && browser && s.alive && s.frame && s.frame->IsValid() && s.frame->IsMain() && browser->GetMainFrame()
      && s.frame->GetIdentifier() == browser->GetMainFrame()->GetIdentifier();
  }
  template <class L> void failed(L& lane, const std::string& id, int slot, const Tx& tx, const char* code) {
    if (tx.kind == Tx::Consumer) { if (tx.release) released(lane); reply(lane, id, tx.seq, slot ? "cancel" : "data", {{"error", code}}); }
    else if (tx.kind == Tx::Takeover) {
      // The app's live hold could not be verifiably cancelled: refuse the adoption. Live stays muted until neutral.
      if (session.pending(tx.op)) { session.finish(tx.op); session.publish({{"type", "reply"}, {"context", id}, {"id", tx.op}, {"error", "cleanup-unverified"}}); }
      abandonAll(id, true); // every kind this adoption gated
    }
    // Lost: bounded by the shared deadline. Ownership ends; live input returns only after neutral evidence.
    else if (tx.kind == Tx::Lost) abandon(lane, id, true);
  }
  template <class L> void sendGuard(L& lane, const std::string& id, const Json& guard) {
    auto found = scopes.find(id); if (found == scopes.end() || !found->second.frame || !found->second.frame->IsValid()) return;
    auto message = CefProcessMessage::Create(lane.message()); message->GetArgumentList()->SetString(0, id);
    message->GetArgumentList()->SetString(1, guard.dump()); found->second.frame->SendProcessMessage(PID_RENDERER, message);
  }
  template <class L> void deadline(L& lane, const std::string& id, uint64_t token) {
    CefPostDelayedTask(TID_UI, new Task([weak = weak_from_this(), index = lane.index, id, token] {
      if (const auto p = weak.lock()) p->laneAt(index, [&](auto& l) { p->deadlineExpired(l, id, token); });
    }), takeoverDeadlineMs);
  }
  template <class L> void start(L& lane, const std::string& id, Scope& s, int slot, typename L::Entry tx) {
    if (tx.plan.empty()) {
      if (tx.kind == Tx::Consumer) {
        if (tx.release) released(lane);
        reply(lane, id, tx.seq, slot ? "cancel" : "data", {{"ok", true}, {"dispatched", 0}, {"prevented", false}, {"resynced", tx.resynced}});
      } else if (tx.kind == Tx::Blur) cancelled(lane, s, id, "blur");
      return;
    }
    tx.token = ++lane.token; tx.scope = id;
    // Arm the private document guard first; native input is sent only after it confirms (no IPC ordering guess).
    const auto guard = tx.plan.guard(tx.token);
    const bool bounded = tx.kind == Tx::Takeover || tx.kind == Tx::Lost; const uint64_t token = tx.token;
    lane.tx[slot] = std::move(tx);
    sendGuard(lane, id, guard);
    // A takeover or native-owned Lost cleanup has its own deadline: an unconfirmed guard must not keep the gate (and
    // live input muted) forever. Late receipts miss by token.
    if (bounded) deadline(lane, id, token);
  }
  /** A native-owned cleanup was abandoned (adopt cancelled, or its deadline): disarm only that plan's guard token. */
  template <class L> void nativeAbandon(L& lane, const std::string& id, bool expired) {
    if (!lane.tx[1] || lane.tx[1]->scope != id || (lane.tx[1]->kind != Tx::Takeover && lane.tx[1]->kind != Tx::Lost)) return;
    auto tx = std::move(*lane.tx[1]); lane.tx[1].reset();
    sendGuard(lane, id, Json{{"token", tx.token}, {"disarm", true}});
    if (expired) failed(lane, id, 1, tx, "cleanup-unverified"); else abandonAll(id, true);
  }
  template <class L> void deadlineExpired(L& lane, const std::string& id, uint64_t token) {
    if (!closed && lane.tx[1] && lane.tx[1]->scope == id && lane.tx[1]->token == token) nativeAbandon(lane, id, true);
  }
  template <class L> void request(L& lane, const std::string& id, Scope& s, const Json& packet) {
    const std::string slotName = packet.at("slot"); const uint64_t seq = packet.at("seq");
    const int slot = slotName == "data" ? 0 : slotName == "cancel" ? 1 : -1;
    if (slot < 0) throw std::invalid_argument("native-response");
    const std::string busy = std::string(lane.name) + "-busy", unassociated = std::string(lane.name) + "-unassociated";
    auto refuse = [&](const std::string& code) { reply(lane, id, seq, slotName.c_str(), {{"error", code}}); };
    if (lane.tx[slot]) return refuse(busy);
    if (lane.scope != id || !current(s, slot == 1)) return refuse("consumer-retired");
    typename L::Entry tx; tx.seq = seq;
    try {
      if (slot == 0) {
        for (const auto& [op, event] : s.events[lane.index]) if (session.pending(op) && s.operations.contains(op)) { tx.op = op; break; }
        if (!tx.op) return refuse(unassociated);
        if (const char* refusal = plan(lane, s.events[lane.index].at(tx.op), packet, tx.plan)) return refuse(refusal);
      } else {
        bool pending = false; for (const auto& [op, cleanup] : s.operations) pending |= session.pending(op);
        if (!pending) return refuse(unassociated);
        if (packet.value("release", false)) { auto r = lane.policy.release(); tx.plan = std::move(r.cancel); tx.release = true; tx.resynced = r.resynced; }
        else tx.plan = lane.policy.cancel();
      }
    } catch (const std::invalid_argument& e) { return refuse(e.what()); }
    start(lane, id, s, slot, std::move(tx));
  }
  template <class L> int slotOf(L& lane, const std::string& id, uint64_t token) {
    for (int i = 0; i < 2; ++i) if (lane.tx[i] && lane.tx[i]->scope == id && lane.tx[i]->token == token) return i;
    return -1;
  }
  template <class L> void armed(L& lane, const std::string& id, Scope& s, uint64_t token) {
    const int slot = slotOf(lane, id, token); if (slot < 0 || lane.tx[slot]->armed) return;
    auto& tx = *lane.tx[slot];
    // Data input needs the exact current document; cancellation may finish on a retired one, and
    // native-owned cleanup after core loss needs only the live document.
    const bool ok = tx.kind == Tx::Lost ? reachable(s) : current(s, slot == 1 || tx.native()) && (slot != 0 || session.pending(tx.op));
    if (!ok) { auto gone = std::move(tx); lane.tx[slot].reset(); failed(lane, id, slot, gone, "consumer-retired"); return; }
    tx.armed = true;
    try { inject(lane, tx.plan); }
    catch (const std::invalid_argument& e) { auto gone = std::move(tx); lane.tx[slot].reset(); failed(lane, id, slot, gone, e.what()); }
  }
  template <class L> void done(L& lane, const std::string& id, Scope& s, const Json& receipt) {
    const int slot = slotOf(lane, id, receipt.at("token").get<uint64_t>()); if (slot < 0) return;
    if (!lane.tx[slot]->armed) {
      // The guard refused to arm (no trusted observable for this plan): never timed out as a success.
      if (!receipt.value("unobservable", false)) return;
      auto gone = std::move(*lane.tx[slot]); lane.tx[slot].reset(); return failed(lane, id, slot, gone, "input-target-unavailable");
    }
    auto tx = std::move(*lane.tx[slot]); lane.tx[slot].reset();
    if (const char* mismatch = verify(lane, tx, receipt)) return failed(lane, id, slot, tx, mismatch);
    switch (tx.kind) {
      case Tx::Blur: cancelled(lane, s, id, "blur"); return;
      case Tx::Lost: abandon(lane, id, true); return; // verified neutral: end ownership, live returns after resync
      case Tx::Takeover: {
        // The app's live hold is cancelled; only now does the renderer see the adoption (after every kind's takeover).
        if (!session.pending(tx.op) || !current(s)) return failed(lane, id, slot, tx, "consumer-retired");
        bool waiting = false; eachLane([&](auto& l) { waiting |= l.tx[1] && l.tx[1]->scope == id && l.tx[1]->kind == Tx::Takeover && l.tx[1]->op == tx.op; });
        if (waiting) return;
        s.operations.emplace(tx.op, false);
        post(s.frame, id, {{"version", 1}, {"type", "request"}, {"id", tx.op}, {"request", tx.deferred}}); return;
      }
      case Tx::Consumer: break;
    }
    if (tx.release) released(lane);
    reply(lane, id, tx.seq, slot ? "cancel" : "data", {{"ok", true}, {"dispatched", tx.plan.events.size()}, {"prevented", receipt.value("prevented", false)}, {"resynced", tx.resynced}});
  }
  /**
   * Core/native lane lost while replay owns the kind: bounded native cleanup independent of that lane. An in-flight
   * takeover or cancellation becomes Lost and keeps (or gains) the shared deadline, so an unconfirmed guard ends
   * ownership instead of quarantining live input forever.
   */
  template <class L> void laneLost(L& lane) {
    if (!lane.policy.gated()) return;
    auto found = scopes.find(lane.scope);
    if (found == scopes.end() || !reachable(found->second)) { abandon(lane, lane.scope); return; } // no document: nothing to activate
    lane.tx[0].reset();
    if (lane.tx[1]) {
      const bool bounded = lane.tx[1]->kind == Tx::Takeover || lane.tx[1]->kind == Tx::Lost;
      lane.tx[1]->kind = Tx::Lost; lane.tx[1]->deferred = nullptr;
      if (!bounded) deadline(lane, lane.scope, lane.tx[1]->token);
      return; // in-flight cleanup finishes natively
    }
    typename L::Entry tx; tx.kind = Tx::Lost; tx.plan = lane.policy.cancel();
    if (tx.plan.empty()) { abandon(lane, lane.scope, true); return; }
    start(lane, found->first, found->second, 1, std::move(tx));
  }
  /** App-scoped focus/capture loss: cancel replay-owned state of the kind immediately, outside rendering. */
  template <class L> void focusLost(L& lane) {
    if (!lane.policy.gated()) return;
    auto found = scopes.find(lane.scope); if (found == scopes.end()) return;
    if (lane.tx[0] && !lane.tx[0]->native()) reply(lane, found->first, lane.tx[0]->seq, "data", {{"error", "focus-lost"}});
    if (lane.tx[1]) {
      // A takeover is already cancelling natively and the runtime has not seen this adoption yet.
      if (lane.tx[1]->kind != Tx::Takeover) cancelled(lane, found->second, found->first, "blur");
      return;
    }
    typename L::Entry tx; tx.kind = Tx::Blur; tx.plan = lane.policy.cancel(); lane.tx[0].reset();
    start(lane, found->first, found->second, 1, std::move(tx));
  }
  /** Neutral live evidence after release: the document learns it, and ownership of the kind ends. */
  template <class L> void liveNeutral(L& lane) {
    if (auto found = scopes.find(lane.scope); found != scopes.end()) post(found->second.frame, found->first, {{"version", 1}, {"type", std::string(lane.name) + "-live"}, {"neutral", true}});
    if (!lane.policy.gated()) lane.scope.clear();
  }
  /** Releases the kind's native gate when a finished release control dispatched nothing natively. */
  template <class L> void releaseFinished(L& lane, const std::string& id) {
    if (lane.scope == id && !lane.tx[0] && !lane.tx[1]) abandon(lane, id, true);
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
        for (auto& events : s.events) events.erase(operation);
        eachLane([&](auto& lane) {
          if (lane.tx[0] && lane.tx[0]->scope == id && lane.tx[0]->op == operation) lane.tx[0].reset();
          if (lane.tx[1] && lane.tx[1]->scope == id && lane.tx[1]->kind == Tx::Takeover && lane.tx[1]->op == operation) nativeAbandon(lane, id, false);
        });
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
        std::set<std::string> tracks[kKinds];
        if (request.contains("trackDescriptors") && request.at("trackDescriptors").is_array())
          for (const auto& t : request.at("trackDescriptors")) eachLane([&](auto& lane) { if (t.value("kind", "") == lane.name) tracks[lane.index].insert(t.at("trackId").get<std::string>()); });
        // Gate native live input synchronously BEFORE the renderer sees the adoption: every kind or none.
        const char* refusal = nullptr;
        eachLane([&](auto& lane) { if (!refusal && !tracks[lane.index].empty() && (!available(lane) || lane.policy.gated())) refusal = available(lane) ? "source-busy" : "kind-unavailable"; });
        if (refusal) { session.finish(operation); session.publish({{"type", "reply"}, {"context", id}, {"id", operation}, {"error", refusal}}); return; }
        for (int k = 0; k < kKinds; ++k) { s.tracks[k] = std::move(tracks[k]); s.events[k].clear(); }
        bool deferred = false;
        eachLane([&](auto& lane) {
          if (s.tracks[lane.index].empty()) return;
          lane.policy.acquire(); lane.scope = id; lane.tx[0].reset(); lane.tx[1].reset(); acquired(lane);
          // Live input the app already received is cancelled natively before the renderer sees the adoption.
          if (auto take = lane.policy.takeover(); !take.empty()) {
            typename std::remove_reference_t<decltype(lane)>::Entry tx; tx.kind = Tx::Takeover; tx.op = operation; tx.plan = std::move(take); tx.deferred = request;
            start(lane, id, s, 1, std::move(tx)); deferred = true;
          }
        });
        if (deferred) return;
      }
      if (request.value("role", "") == "consume" && request.contains("event")) {
        const auto& event = request.at("event"); const std::string track = event.value("trackId", "");
        eachLane([&](auto& lane) { if (s.tracks[lane.index].contains(track) && carries(lane, event.at("data"))) s.events[lane.index].emplace(operation, event.at("data")); });
      }
      if (cleanup) s.releaseOps.insert(operation);
      s.operations.emplace(operation, cleanup);
      post(s.frame, id, {{"version", 1}, {"type", "request"}, {"id", operation}, {"request", request}});
    } catch (...) { session.fail(); }
  }
};
std::shared_ptr<BrowserBridge> BrowserBridge::create(Json bootstrap, std::function<Json()> modes, std::function<bool(int&, int&)> mouseView, std::function<bool()> keyboardFocus) {
  try {
    if (!bootstrap.is_object()) return {};
    auto p = std::make_shared<Impl>(std::move(bootstrap), std::move(modes), std::move(mouseView), std::move(keyboardFocus)); std::weak_ptr<Impl> weak = p;
    p->authority->onRetire = [weak](const DocumentGrant& grant) {
      if (const auto p = weak.lock()) for (auto& [id, s] : p->scopes) if (s.grant && s.grant->generation == grant.generation && s.grant->nonce == grant.nonce) p->retire(s);
    };
    p->session.onPacket = [weak](Json packet) {
      if (!CefPostTask(TID_UI, new Task([weak, packet = std::move(packet)]() mutable {
        if (const auto p = weak.lock()) { if (!p->closed && p->session.active()) p->core(std::move(packet)); p->session.dispatched(); }
      }))) if (const auto p = weak.lock()) p->session.fail();
    };
    // Native cleanup is armed BEFORE the documents learn they are retired (renderer messages stay ordered).
    p->session.onLost = [weak] { CefPostTask(TID_UI, new Task([weak] { if (const auto p = weak.lock()) { p->eachLane([&](auto& lane) { p->laneLost(lane); }); p->retireCurrent(); p->authority->retire(); } })); };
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
  p_->retireCurrent(); p_->eachLane([&](auto& lane) { p_->abandon(lane, lane.scope); }); if (p_->browser) p_->authority->close(p_->browser->GetIdentifier()); p_->closed = true; p_->session.close(); p_->scopes.clear(); p_->browser = nullptr;
}
bool BrowserBridge::liveMouse(const mouse::LiveInput& input) {
  bool neutral = false; const bool deliver = p_->mouse.policy.live(input, &neutral);
  if (neutral) p_->liveNeutral(p_->mouse);
  return deliver;
}
void BrowserBridge::setTakeoverDeadline(int64_t ms) { p_->takeoverDeadlineMs = ms; }
void BrowserBridge::inputFocusLost(bool windowFocus) {
  if (windowFocus) { bool neutral = false; p_->keyboard.policy.liveFocusLost(&neutral); if (neutral) p_->liveNeutral(p_->keyboard); }
  p_->eachLane([&](auto& lane) { if (windowFocus || lane.index != Impl::kKeyboard) p_->focusLost(lane); });
}
bool BrowserBridge::liveKey(const keyboard::LiveKey& input) {
  bool neutral = false; const bool deliver = p_->keyboard.policy.live(input, &neutral);
  if (neutral) p_->liveNeutral(p_->keyboard);
  return deliver;
}
bool BrowserBridge::liveIme(keyboard::LiveIme input) {
  bool neutral = false; const bool deliver = p_->keyboard.policy.liveIme(input, &neutral);
  if (neutral) p_->liveNeutral(p_->keyboard);
  return deliver;
}
bool BrowserBridge::keyboardOwnsFocus() const { return p_->keyboardOwnsFocus; }
bool BrowserBridge::message(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message) {
  const auto name = message->GetName().ToString();
  int receiptKind = -1; bool armedReceipt = false;
  p_->eachLane([&](auto& lane) {
    if (name == lane.message("-armed")) { receiptKind = lane.index; armedReceipt = true; } else if (name == lane.message("-done")) receiptKind = lane.index;
  });
  if (name != "recorded-input-created" && name != "recorded-input-released" && name != "recorded-input-packet" && receiptKind < 0) return false;
  const bool guardReceipt = receiptKind >= 0;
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
    if (guardReceipt) {
      p_->laneAt(static_cast<Impl::Index>(receiptKind), [&](auto& lane) {
        // Token-bound guard receipts, bounded per kind (keyboard receipts carry observed key facts).
        const std::string text = args->GetString(3).ToString(); if (text.empty() || text.size() > lane.receiptBytes) return;
        auto receipt = parseLaneJson(text); if (!receipt.is_object() || !receipt.contains("token") || !receipt.at("token").is_number_unsigned()) return;
        if (armedReceipt) p_->armed(lane, id, s, receipt.at("token").get<uint64_t>()); else p_->done(lane, id, s, receipt);
      });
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
    } else if (type == "reply") {
      const auto operation = packet.at("id").get<uint64_t>(); const auto pending = s.operations.find(operation);
      if (pending == s.operations.end() || !p_->current(s, pending->second) || !p_->session.pending(operation)) return true;
      // An applied kind receipt cannot precede its native dispatch receipt.
      p_->eachLane([&](auto& lane) { if (lane.tx[0] && lane.tx[0]->scope == id && lane.tx[0]->op == operation) throw std::invalid_argument(std::string(lane.name) + "-receipt-early"); });
      s.operations.erase(pending); for (auto& events : s.events) events.erase(operation); p_->session.finish(operation);
      // A finished release ends replay ownership even when the kind adapter dispatched nothing natively.
      if (s.releaseOps.erase(operation)) p_->eachLane([&](auto& lane) { p_->releaseFinished(lane, id); });
    } else if (type == "resync") { if (!p_->current(s, true)) return true; }
    else if (type == "fault") { if (!p_->current(s, true)) return true; }
    else { p_->eachLane([&](auto& lane) { if (type == lane.name) p_->request(lane, id, s, packet); }); return true; } // a kind's native association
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
  if (!context_->Eval(kInputGuard, "", 0, factory, error) || !factory || !factory->IsFunction()) return;
  auto receipt = CefV8Value::CreateFunction("recordedInputGuardReceipt", this);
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
  if (const int kind = kindOf(name, "recorded-input-"); kind >= 0) {
    const auto args = message->GetArgumentList();
    if (args->GetSize() != 2 || args->GetType(0) != VTYPE_STRING || args->GetType(1) != VTYPE_STRING || args->GetString(0).ToString() != key_) return false;
    try {
      const auto text = args->GetString(1).ToString(); if (text.size() > kResponseBytes) throw std::invalid_argument("native-bound");
      const auto guard = parseLaneJson(text); const auto token = guard.at("token").get<uint64_t>();
      if (released_ || !guardArm_ || !context_ || !context_->IsValid() || !context_->Enter()) return true; // never confirms: input is not sent
      const auto kindName = CefV8Value::CreateString(kKinds[kind]), id = CefV8Value::CreateDouble(static_cast<double>(token));
      if (guard.value("disarm", false)) { // token-bound, no receipt
        guardArm_->ExecuteFunctionWithContext(context_, nullptr, {kindName, id, CefV8Value::CreateNull(), CefV8Value::CreateNull()});
        context_->Exit(); return true;
      }
      auto strings = [](const Json& list) {
        auto array = CefV8Value::CreateArray(static_cast<int>(list.size())); int i = 0;
        for (const auto& t : list) array->SetValue(i++, CefV8Value::CreateString(t.get<std::string>()));
        return array;
      };
      CefRefPtr<CefV8Value> expect = CefV8Value::CreateArray(static_cast<int>(guard.at("expect").size()));
      int i = 0; for (const auto& types : guard.at("expect")) expect->SetValue(i++, strings(types));
      CefV8ValueList arguments = {kindName, id, expect, strings(guard.at("suppress"))};
      if (guard.contains("editable")) {
        auto editable = CefV8Value::CreateArray(static_cast<int>(guard.at("editable").size())); i = 0;
        for (const auto& e : guard.at("editable")) editable->SetValue(i++, CefV8Value::CreateBool(e.get<bool>()));
        arguments.push_back(editable);
      }
      const auto accepted = guardArm_->ExecuteFunctionWithContext(context_, nullptr, arguments);
      context_->Exit();
      // A plan without a trusted observable (no focused editable target for text) is refused, never timed out.
      if (accepted && accepted->IsBool() && !accepted->GetBoolValue()) send(std::string("recorded-input-") + kKinds[kind] + "-done", Json{{"token", token}, {"unobservable", true}}.dump());
      else send(std::string("recorded-input-") + kKinds[kind] + "-armed", Json{{"token", token}}.dump());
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
    if (const int kind = kindOf(type); kind >= 0) slots_[kind][packet.value("slot", "") == "data" ? 0 : 1] = false;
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
    if (name == "recordedInputGuardReceipt") {
      // Only the private guard closure holds this callback: kind, token, prevented, bounded observed facts (JSON).
      if (args.size() != 4 || !args[0]->IsString() || !args[1]->IsDouble() || !args[2]->IsBool() || !args[3]->IsString()) return true;
      const int kind = kindOf(args[0]->GetStringValue().ToString()); const double token = args[1]->GetDoubleValue();
      if (kind < 0 || token < 1 || token > 9007199254740991.0) return true;
      Json receipt = {{"token", static_cast<uint64_t>(token)}, {"prevented", args[2]->GetBoolValue()}};
      // Over-long facts are dropped: the native comparison then fails closed instead of the receipt hanging.
      if (const auto facts = args[3]->GetStringValue().ToString(); !facts.empty() && facts.size() <= 3072) receipt["facts"] = parseLaneJson(facts);
      send(std::string("recorded-input-") + kKinds[kind] + "-done", receipt.dump());
      return true;
    }
    if (name == "recordedInputListen" && args.size() == 1 && args[0]->IsFunction() && !listener_) {
      listener_ = args[0]; result = CefV8Value::CreateBool(true);
      if (!pendingBind_.empty()) { auto text = std::move(pendingBind_); pendingBind_.clear(); deliver(text); }
    } else if (name == "recordedInputSend" && bound_ && args.size() == 1 && args[0]->IsString()) {
      const auto text = args[0]->GetStringValue().ToString();
      if (text.empty() || text.size() > kResponseBytes) return true;
      const auto packet = parseLaneJson(text); const std::string type = packet.value("type", "");
      const int kind = kindOf(type);
      if (packet.value("version", 0) != 1 || (type != "ready" && type != "support" && type != "reply" && type != "resync" && type != "fault" && kind < 0)) return true;
      if (kind >= 0) {
        // Per kind, one data and one reserved cancellation association; the browser binds each to an exact operation.
        const std::string slot = packet.value("slot", ""); bool& busy = slots_[kind][slot == "data" ? 0 : 1];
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
