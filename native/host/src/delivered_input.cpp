#include "delivered_input.h"
#include <windows.h>
#include <bcrypt.h>
#include <algorithm>
#include <cmath>
#include "delivered_observer.h"
#include "include/cef_task.h"
#include "include/wrapper/cef_closure_task.h"
#include "include/base/cef_callback.h"

namespace deliveredinput {
namespace {
constexpr size_t kEvent = 120 * 1024 - 80, kBytes = 1024 * 1024;
std::string randomId() {
  unsigned char data[32]; if (BCryptGenRandom(nullptr, data, sizeof(data), BCRYPT_USE_SYSTEM_PREFERRED_RNG)) throw std::runtime_error("Observation credential unavailable");
  std::string out; for (auto v : data) { out += "0123456789abcdef"[v >> 4]; out += "0123456789abcdef"[v & 15]; } return out;
}
bool token(const Json& j) { return j.is_string() && !j.get_ref<const std::string&>().empty() && j.get_ref<const std::string&>().size() <= 160; }
bool validBootstrap(const Json& b) {
  if (!b.is_object() || b.value("version", 0) != 1) return false;
  for (const auto* key : {"token", "epoch"}) if (!b.contains(key) || !b[key].is_string() || b[key].get_ref<const std::string&>().size() != 64 || b[key].get_ref<const std::string&>().find_first_not_of("0123456789abcdef") != std::string::npos) return false;
  if (!b.contains("runEpoch") || !token(b["runEpoch"]) || !b.contains("origin") || !b["origin"].is_string() || !b.contains("routes") || !b["routes"].is_array() || b["routes"].empty() || b["routes"].size() > 32) return false;
  const auto origin = b["origin"].get<std::string>();
  if (!origin.starts_with("http://127.0.0.1:") || origin.size() <= 17 || origin.size() > 64 || origin.find_first_not_of("0123456789", 17) != std::string::npos) return false;
  for (const auto& r : b["routes"]) {
    if (!r.is_object() || !r.contains("url") || !r["url"].is_string() || !r.contains("surfaceId") || !token(r["surfaceId"]) || !r.contains("enabledKinds") || !r["enabledKinds"].is_array() || r["enabledKinds"].size() > 3) return false;
    const auto url = r["url"].get<std::string>(); if (url.size() > 8192 || (!url.starts_with("https://") && !url.starts_with("http://"))) return false;
    for (const auto& kind : r["enabledKinds"]) if (kind != "mouse" && kind != "keyboard" && kind != "hands") return false;
  }
  return true;
}
std::vector<recordedinput::Route> routes(const Json& b) {
  if (!validBootstrap(b)) throw std::runtime_error("Invalid observation bootstrap");
  std::vector<recordedinput::Route> result;
  for (const auto& r : b["routes"]) result.push_back({r.at("url"), "managed-app", r.at("surfaceId"), r.at("enabledKinds").get<std::vector<std::string>>()});
  return result;
}
std::string id(CefRefPtr<CefFrame> frame) { return frame ? frame->GetIdentifier().ToString() : ""; }
// The panel's applied-Pause authority: only a holder of the bootstrap token (never given to the page) can derive it.
std::string pauseAuthority(const std::string& token) {
  const std::string input = "app.applied-pause.v1:" + token; unsigned char digest[32];
  if (BCryptHash(BCRYPT_SHA256_ALG_HANDLE, nullptr, 0, (PUCHAR)input.data(), ULONG(input.size()), digest, sizeof(digest))) throw std::runtime_error("Pause authority unavailable");
  std::string out; for (auto v : digest) { out += "0123456789abcdef"[v >> 4]; out += "0123456789abcdef"[v & 15]; } return out;
}
}
Json environment() {
  wchar_t value[32768]{}; const auto size = GetEnvironmentVariableW(L"APP_DELIVERED_INPUT", value, 32768); SetEnvironmentVariableW(L"APP_DELIVERED_INPUT", nullptr);
  if (!size || size >= 32768) return nullptr;
  const auto length = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, value, int(size), nullptr, 0, nullptr, nullptr);
  if (length <= 0 || length > 128 * 1024) return nullptr;
  std::string text(size_t(length), '\0'); WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, value, int(size), text.data(), length, nullptr, nullptr);
  auto boot = Json::parse(text, nullptr, false); try { return validBootstrap(boot) ? boot : Json(nullptr); } catch (...) { return nullptr; }
}
Browser::Browser(Json bootstrap) : boot_(std::move(bootstrap)), authority_(boot_.at("runEpoch"), routes(boot_), randomId) {
  pauseAuthority_ = pauseAuthority(boot_.at("token"));
  authority_.onGrant = [this](const auto&) {
    // An edge sent to a replaced document is never applied here; the new document starts from the applied state.
    if (hooked_) { const auto frame = frame_; unhook("document-replaced"); frame_ = frame; }
    document_ = randomId(); source_ = randomId(); ipc_ = sequence_ = 0; registered_ = false; grantTransitions_ = sentTransitions_; losses_.clear();
  };
  authority_.onRetire = [this](const auto&) {
    if (registered_) append({{"kind", "terminal"}, {"documentEpoch", document_}, {"reason", "document-retired"}}, true);
    if (frame_ && !binding_.empty()) { auto m = CefProcessMessage::Create("app-delivered-revoke"); m->GetArgumentList()->SetString(0, binding_); frame_->SendProcessMessage(PID_RENDERER, m); }
    registered_ = false; losses_.clear();
    // Observation retires; control does not. A same-document URL change or a navigation that never commits leaves the
    // document and its frame hook in place, so binding_, frame_ and hooked_ stay for Pause until the document ends.
    if (!hooked_) binding_.clear();
    std::lock_guard lock(mutex_); data_.clear(); bytes_ = 0;
  };
}
Browser::~Browser() { socket_.stop(); }
bool Browser::start() {
  socket_.sessionToken = boot_["token"]; socket_.sessionOrigin = boot_["origin"]; socket_.sessionAuthentication = socket_.sessionToken + boot_["epoch"].get<std::string>() + "1";
  socket_.sessionFrameType = 25; socket_.orderedNext = [this] { return next(); };
  socket_.onDisconnect = [this] { fault("transport-lost"); };
  socket_.onMessage = [this](const uint8_t* data, size_t size) {
    if (size != 9 || data[0] != 111) { fault("invalid-input"); return; }
    double p0; memcpy(&p0, data + 1, 8); if (!std::isfinite(p0) || p0 < 0) { fault("invalid-input"); return; }
    const double clocks[]{p0, channel::hostTimeMs(), channel::hostTimeMs()}; socket_.publish(static_cast<channel::MessageType>(22), clocks, sizeof(clocks));
  };
  return socket_.start();
}
Json Browser::receipt() const { return {{"version", 1}, {"url", socket_.url()}}; }
void Browser::fault(const char* reason) { int expected = 0; const std::string r(reason); fault_.compare_exchange_strong(expected, r == "transport-lost" ? 2 : r == "invalid-input" ? 3 : r == "unsupported-pointer-mode" ? 4 : r == "clock-discontinuity" ? 5 : r == "ime-end-lost" ? 6 : r == "capture-order-lost" ? 7 : 1); }
bool Browser::append(Json record, bool control) {
  // An in-band applied record keeps its order among publications, so it shares the data queue, but only from the
  // reserved metadata capacity: it never displaces or waits behind the movement backlog's own budget.
  const bool frontier = !control && record.value("kind", "") == "control";
  const auto text = record.dump(); std::unique_lock lock(mutex_, std::try_to_lock);
  if (!lock.owns_lock()) { fault("producer-overflow"); return false; }
  if (fault_) return false;
  if (text.size() > (control || frontier ? 16384 : kEvent) || (control ? controls_.size() >= 4 : frontier ? data_.size() >= 68 || bytes_ + text.size() > kBytes : data_.size() >= 64 || bytes_ + text.size() > kBytes - 65536)) { fault("producer-overflow"); return false; }
  if (control) { if (record.value("kind", "") == "register") queueDocument_ = record.at("documentEpoch"); controls_.push_back(text); } else { bytes_ += text.size(); data_.push_back(text); }
  return true;
}
std::vector<uint8_t> Browser::next() {
  std::string text;
  { std::lock_guard lock(mutex_);
    if (!controls_.empty()) { text = std::move(controls_.front()); controls_.pop_front(); }
    else if (fault_ && !terminalSent_) { terminalSent_ = true; data_.clear(); bytes_ = 0; const char* reason = fault_ == 2 ? "transport-lost" : fault_ == 3 ? "invalid-input" : fault_ == 4 ? "unsupported-pointer-mode" : fault_ == 5 ? "clock-discontinuity" : fault_ == 6 ? "ime-end-lost" : fault_ == 7 ? "capture-order-lost" : "producer-overflow"; text = Json{{"kind", "terminal"}, {"documentEpoch", queueDocument_}, {"reason", reason}}.dump(); }
    else if (!data_.empty()) { text = std::move(data_.front()); data_.pop_front(); bytes_ -= text.size(); }
    else return {};
  }
  if (wire_ == UINT32_MAX) { fault("producer-overflow"); return {}; }
  std::vector<uint8_t> bytes(80 + text.size()); channel::Header h{25, 1, 0, ++wire_, channel::hostTimeMs()};
  memcpy(bytes.data(), &h, 16); const auto epoch = boot_["epoch"].get<std::string>(); memcpy(bytes.data() + 16, epoch.data(), 64); memcpy(bytes.data() + 80, text.data(), text.size()); return bytes;
}
void Browser::bind(CefRefPtr<CefBrowser> browser) { browser_ = browser; authority_.bind(browser->GetIdentifier()); }
void Browser::loaded(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, bool committed) {
  if (!browser_ || browser_->GetIdentifier() != browser->GetIdentifier() || !frame->IsMain()) return;
  // A commit after a navigation began replaces the adopted document (its hook goes with it). A commit with no navigation
  // pending since adoption is that document's own load start, reported after its hello.
  if (committed && navigating_) { authority_.retire(); unhook("document-replaced"); }
  frame_ = frame;
  if (!authority_.current()) authority_.loaded(browser->GetIdentifier(), id(frame), true, frame->GetURL().ToString());
}
void Browser::address(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, const std::string& url) { if (browser && frame) authority_.address(browser->GetIdentifier(), id(frame), frame->IsMain(), url); }
void Browser::beforeBrowse(CefRefPtr<CefFrame> frame) { if (!frame || !frame->IsMain()) return; if (!binding_.empty()) navigating_ = true; retire(); }
void Browser::retire() { authority_.retire(); if (!hooked_) { binding_.clear(); frame_ = nullptr; } }
void Browser::unhook(const char* reason) {
  hooked_ = navigating_ = false; hookNonce_.clear(); hookFrame_.clear(); binding_.clear(); frame_ = nullptr;
  if (command_) { const auto old = *command_; command_.reset(); controlSequence_ = 0; refuse(old, reason, false, commandFrom_); }
}
void Browser::focus(bool focused) {
  focused_ = focused;
  if (!observing()) return;
  auto message = CefProcessMessage::Create("app-delivered-focus"); auto args = message->GetArgumentList(); args->SetString(0, binding_); args->SetBool(1, focused); frame_->SendProcessMessage(PID_RENDERER, message);
}
void Browser::compositionStarted() {
  if (!observing()) return;
  auto message = CefProcessMessage::Create("app-delivered-ime-start"); message->GetArgumentList()->SetString(0, binding_); frame_->SendProcessMessage(PID_RENDERER, message);
}
void Browser::compositionEnded(const std::wstring& text) {
  if (!observing()) return;
  auto message = CefProcessMessage::Create("app-delivered-ime-end"); auto args = message->GetArgumentList(); args->SetString(0, binding_); args->SetString(1, text); frame_->SendProcessMessage(PID_RENDERER, message);
}
void Browser::captureLost() {
  if (!observing()) return;
  if (losses_.size() >= 4) { fault("capture-order-lost"); return; }
  const auto serial = ++lossSerial_; losses_.push_back(serial);
  auto message = CefProcessMessage::Create("app-delivered-capture-lost"); auto args = message->GetArgumentList();
  args->SetString(0, binding_); args->SetString(1, std::to_string(serial)); args->SetString(2, std::to_string(sentTransitions_ - grantTransitions_));
  frame_->SendProcessMessage(PID_RENDERER, message);
  std::weak_ptr<Browser> self = weak_from_this();
  CefPostDelayedTask(TID_UI, CefCreateClosureTask(base::BindOnce([](std::weak_ptr<Browser> self, uint64_t serial) {
    if (auto b = self.lock()) b->captureDeadline(serial);
  }, self, serial)), 250);
}
void Browser::captureDeadline(uint64_t serial) {
  // Only a loss whose cancel this document has not yet published; the observer decides (it may be in flight).
  if (std::find(losses_.begin(), losses_.end(), serial) == losses_.end() || !observing()) return;
  auto message = CefProcessMessage::Create("app-delivered-capture-deadline"); auto args = message->GetArgumentList();
  args->SetString(0, binding_); args->SetString(1, std::to_string(serial)); frame_->SendProcessMessage(PID_RENDERER, message);
}
void Browser::grant() {
  const auto& g = authority_.current(); if (!g || !frame_ || binding_.empty()) return;
  auto m = CefProcessMessage::Create("app-delivered-grant"); auto v = m->GetArgumentList();
  v->SetString(0, binding_); v->SetString(1, g->nonce); v->SetString(2, document_); v->SetString(3, source_); v->SetString(4, std::to_string(g->generation)); v->SetString(5, Json(g->route.enabledKinds).dump()); v->SetBool(6, focused_); v->SetString(7, appliedJson().dump()); documentFocused_ = focused_; frame_->SendProcessMessage(PID_RENDERER, m);
}
Json Browser::appliedJson() const { return {{"paused", applied_.paused}, {"revision", applied_.revision}, {"commandId", applied_.commandId.empty() ? Json(nullptr) : Json(applied_.commandId)}}; }
void Browser::reply(Json value, const Requester& to) {
  value["kind"] = "control"; value["runEpoch"] = boot_.at("runEpoch");
  if (onControl) onControl(value, to);
}
bool Browser::authorized(Json& value) const {
  if (!value.is_object() || !value.contains("authority") || !value["authority"].is_string()) return false;
  const auto& given = value["authority"].get_ref<const std::string&>(); if (given.size() != pauseAuthority_.size()) return false;
  unsigned char diff = 0; for (size_t i = 0; i < given.size(); ++i) diff |= static_cast<unsigned char>(given[i] ^ pauseAuthority_[i]);
  if (diff) return false; value.erase("authority"); return true;
}
void Browser::refuse(const Json& command, const char* reason, bool inBand, const Requester& to) {
  Json r{{"phase", "refused"}, {"reason", reason}, {"commandId", command.value("commandId", Json(nullptr))}, {"revision", command.value("revision", Json(nullptr))}, {"documentEpoch", command.value("documentEpoch", Json(nullptr))}, {"applied", appliedJson()}};
  // In-band refusals consume no sequence or state; they ride the reserved control queue of the named live document.
  if (inBand && registered_ && !fault_) append({{"kind", "control"}, {"phase", "refused"}, {"documentEpoch", document_}, {"commandId", r["commandId"]}, {"revision", r["revision"]}, {"reason", reason}}, true);
  reply(std::move(r), to);
}
namespace {
bool commandToken(const Json& j) { return j.is_string() && !j.get_ref<const std::string&>().empty() && j.get_ref<const std::string&>().size() <= 80 && j.get_ref<const std::string&>().find_first_of(std::string("\0\r\n", 3)) == std::string::npos; }
bool validCommand(const Json& c) {
  if (!c.is_object() || c.size() != 8 || c.value("version", 0) != 1) return false;
  for (const auto* key : {"runEpoch", "documentEpoch", "sourceEpoch"}) if (!c.contains(key) || !token(c[key])) return false;
  return c.contains("commandId") && commandToken(c["commandId"]) && c.contains("revision") && c["revision"].is_number_unsigned() && c.contains("baseRevision") && c["baseRevision"].is_number_unsigned() && c.contains("paused") && c["paused"].is_boolean();
}
}
void Browser::setAppliedPause(const Json& value, const Requester& from) {
  // A page is an ordinary host-channel client: without the panel's authority a command gets no effect and no reply.
  Json command = value; if (!authorized(command)) return;
  if (!validCommand(command) || command["runEpoch"] != boot_.at("runEpoch")) { refuse(command, "invalid", false, from); return; }
  const auto id = command["commandId"].get<std::string>();
  // Duplicate id: identical content gets the cached receipt, anything else is a conflict (never re-applied).
  for (const auto& [known, entry] : receipts_) if (known == id) { if (entry.at("command") == command) reply(entry.at("receipt"), from); else refuse(command, "conflict", false, from); return; }
  if (command_) { if (*command_ != command) refuse(command, (*command_)["commandId"] == command["commandId"] ? "conflict" : "pending", false, from); else commandFrom_ = from; return; }
  // Control outlives observation: the document's hook (it registered with this run's applied state) is what applies the
  // edge, so a faulted or retired observation does not make the document unreachable for Pause.
  const bool live = hooked_ && command["documentEpoch"] == document_ && command["sourceEpoch"] == source_;
  if (!live || !frame_ || binding_.empty()) { refuse(command, "stale-document", false, from); return; }
  if (command["baseRevision"].get<uint64_t>() != applied_.revision || command["revision"].get<uint64_t>() != applied_.revision + 1) { refuse(command, "revision", true, from); return; }
  command_ = command; commandFrom_ = from; controlSequence_ = 0;
  auto m = CefProcessMessage::Create("app-delivered-pause"); auto v = m->GetArgumentList();
  v->SetString(0, binding_); v->SetString(1, id); v->SetString(2, std::to_string(command["revision"].get<uint64_t>())); v->SetBool(3, command["paused"].get<bool>()); frame_->SendProcessMessage(PID_RENDERER, m);
}
void Browser::appliedPauseStatus(const Json& value, const Requester& from) {
  Json query = value; if (!authorized(query)) return;
  // Without a command id: which document the hook serves now and the run's applied state. Only the authorized panel
  // gets it, so a panel whose observation retired (or never registered) can still address the current document.
  if (query.size() == 0) { reply({{"phase", "status"}, {"status", "current"}, {"applied", appliedJson()}, {"documentEpoch", hooked_ ? Json(document_) : Json(nullptr)}, {"sourceEpoch", hooked_ ? Json(source_) : Json(nullptr)}}, from); return; }
  if (!query.contains("commandId") || !commandToken(query["commandId"])) { reply({{"phase", "status"}, {"status", "invalid"}, {"applied", appliedJson()}}, from); return; }
  for (const auto& [known, entry] : receipts_) if (Json(known) == query["commandId"]) { reply(entry.at("receipt"), from); return; }
  const bool pending = command_ && (*command_)["commandId"] == query["commandId"];
  reply({{"phase", "status"}, {"status", pending ? "pending" : "unknown"}, {"commandId", query["commandId"]}, {"applied", appliedJson()}}, from);
}
bool Browser::message(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame, CefProcessId source, CefRefPtr<CefProcessMessage> message) {
  const auto name = message->GetName().ToString(); if (name != "app-delivered-hello" && name != "app-delivered-data" && name != "app-delivered-release" && name != "app-delivered-applied") return false;
  if (source != PID_RENDERER || !browser_ || !frame || !frame->IsMain() || browser->GetIdentifier() != browser_->GetIdentifier() || !browser->GetMainFrame() || id(frame) != id(browser->GetMainFrame())) return true;
  auto args = message->GetArgumentList(); if (args->GetSize() < 2 || args->GetType(0) != VTYPE_STRING || args->GetType(1) != VTYPE_STRING) return true;
  const auto run = args->GetString(0).ToString(), binding = args->GetString(1).ToString(); if (run != boot_.at("runEpoch").get<std::string>() || binding.size() != 64) return true;
  if (name == "app-delivered-hello") {
    if (registered_ && binding != binding_) return true;
    // A new context in the main frame is a new document: an older hooked document (observation already retired) is gone.
    if (hooked_ && binding != binding_) unhook("document-replaced");
    loaded(browser, frame); if (!authority_.current()) return true;
    binding_ = binding; navigating_ = false; grant(); return true;
  }
  const bool shaped = binding == binding_ && args->GetSize() == 6 && args->GetType(2) == VTYPE_STRING && args->GetType(3) == VTYPE_STRING && args->GetType(4) == VTYPE_STRING && args->GetType(5) == VTYPE_STRING && args->GetString(3).ToString() == document_;
  // The hooked document's own control lane: its binding, grant nonce and frame, whatever its URL is now.
  const bool hook = shaped && hooked_ && args->GetString(2).ToString() == hookNonce_ && id(frame) == hookFrame_;
  if (name == "app-delivered-release" && hook) { end("document-retired"); return true; }
  if (name == "app-delivered-applied") {
    if (!hook) return true;
    // The hook's own report. Valid only for the edge sent to this document; with an in-band record it must name it.
    const auto report = Json::parse(args->GetString(4).ToString(), nullptr, false);
    if (!command_ || !report.is_object() || Json(report.value("commandId", "")) != command_->at("commandId") || report.value("revision", Json()) != (*command_)["revision"] || report.value("paused", Json()) != (*command_)["paused"] || !report.contains("sequence") || !report["sequence"].is_number_unsigned()) return true;
    // The hook applied the edge whatever happened to observation, so there is always a receipt and command_ always
    // clears. The frontier is the in-band record only when native accepted it; a record refused because observation
    // already faulted or retired (or a stopped observer's 0) yields a receipt without a frontier.
    const auto sequence = report["sequence"].get<uint64_t>(); const bool frontier = sequence && sequence == controlSequence_;
    // A record published just before observation retired was refused here: no frontier, and no fault for later documents.
    if (sequence && !frontier && registered_ && !fault_) fault("invalid-input");
    const auto command = *command_; command_.reset(); controlSequence_ = 0;
    applied_ = {command["paused"].get<bool>(), command["revision"].get<uint64_t>(), command["commandId"].get<std::string>()};
    Json receipt{{"phase", "applied"}, {"commandId", command["commandId"]}, {"revision", command["revision"]}, {"paused", command["paused"]}, {"documentEpoch", document_}, {"sourceEpoch", source_}, {"sequence", frontier ? Json(sequence) : Json(nullptr)}, {"kind", "control"}, {"runEpoch", boot_.at("runEpoch")}};
    if (receipts_.size() >= 16) receipts_.pop_front();
    receipts_.emplace_back(command["commandId"].get<std::string>(), Json{{"command", command}, {"receipt", receipt}}); reply(receipt, commandFrom_); commandFrom_.reset(); return true;
  }
  const auto& g = authority_.current();
  if (!g || !shaped || !authority_.accepts(browser->GetIdentifier(), id(frame), true, frame->GetURL().ToString(), run, g->generation, args->GetString(2).ToString())) return true;
  if (name == "app-delivered-release") { retire(); return true; }
  bool accepted = false; const auto wire = args->GetString(5).ToString();
  try {
    if (std::to_string(ipc_ + 1) != wire) throw std::runtime_error("sequence"); ++ipc_;
    const auto utf16 = args->GetString(4); if (utf16.length() > kEvent) throw std::runtime_error("bounds");
    const auto text = utf16.ToString(); if (text.size() > kEvent) throw std::runtime_error("bounds");
    auto m = Json::parse(text, nullptr, false); if (!m.is_object()) throw std::runtime_error("shape");
    const auto kind = m.value("kind", "");
    if (kind == "fault") { fault(m.value("reason", "producer-overflow").c_str()); }
    else if (kind == "register" && !hooked_) {
      // The initial applied state must be exactly what this grant carried: the hook applied it before registering.
      if (!m.contains("control") || m["control"] != appliedJson()) throw std::runtime_error("control");
      hooked_ = true; hookNonce_ = g->nonce; hookFrame_ = id(frame);  // the hook holds this run's applied state even if observation can no longer publish
      m["documentEpoch"] = document_; m["sourceEpoch"] = source_; m["documentGeneration"] = g->generation; m["runEpoch"] = g->runEpoch; m["surfaceId"] = g->route.surfaceId; m["url"] = g->route.url; m["focused"] = documentFocused_;
      accepted = append(std::move(m), true); registered_ = accepted;
    } else if (kind == "control" && registered_ && command_ && !controlSequence_ && m.value("phase", "") == "applied" && m.contains("sequence") && m["sequence"].is_number_unsigned() && m["sequence"].get<uint64_t>() == sequence_ + 1
               && Json(m.value("commandId", "")) == command_->at("commandId") && m.value("revision", Json()) == (*command_)["revision"] && m.value("paused", Json()) == (*command_)["paused"]) {
      m["documentEpoch"] = document_; m["sourceEpoch"] = source_; ++sequence_; accepted = append(std::move(m)); if (accepted) controlSequence_ = sequence_;
    } else if (kind == "publication" && registered_ && m.contains("sequence") && m["sequence"].is_number_unsigned() && m["sequence"].get<uint64_t>() == sequence_ + 1) {
      const bool boundary = m.value("boundary", false);
      // After its own blur boundary a document may publish only boundaries until it declares focus again.
      if (!documentFocused_ && !boundary) throw std::runtime_error("focus");
      if (boundary && m.contains("data") && m["data"].is_object() && m["data"].value("type", "") == "focus" && m["data"].contains("focused") && m["data"]["focused"].is_boolean()) documentFocused_ = m["data"]["focused"].get<bool>();
      const auto& d = m.contains("data") && m["data"].is_object() ? m["data"] : Json::object();
      const bool lost = m.value("inputKind", "") == "mouse" && d.value("type", "") == "cancel" && d.value("reason", "") == "capture-lost";
      if (lost && losses_.empty()) throw std::runtime_error("capture-loss");
      m["documentEpoch"] = document_; ++sequence_; accepted = append(std::move(m));
      if (accepted && lost) losses_.pop_front();
    } else throw std::runtime_error("phase");
  } catch (...) { fault("invalid-input"); }
  auto ack = CefProcessMessage::Create("app-delivered-ack"); auto a = ack->GetArgumentList(); a->SetString(0, binding_); a->SetString(1, wire); a->SetBool(2, accepted); frame->SendProcessMessage(PID_RENDERER, ack); return true;
}
Renderer::Renderer(CefRefPtr<CefFrame> frame, CefRefPtr<CefV8Context> context, std::string run, std::string kinds)
  : frame_(frame), context_(context), run_(std::move(run)), binding_(randomId()), kinds_(std::move(kinds)) {}
bool Renderer::install() {
  CefRefPtr<CefV8Value> factory; CefRefPtr<CefV8Exception> error;
  if (!context_->Eval(kDeliveredObserver, frame_->GetURL(), 0, factory, error) || !factory || !factory->IsFunction()) return false;
  observer_ = factory->ExecuteFunction(nullptr, {CefV8Value::CreateFunction("publish", this), CefV8Value::CreateFunction("clock", this), CefV8Value::CreateFunction("fault", this)});
  if (!observer_ || !observer_->IsObject()) return false;
  auto message = CefProcessMessage::Create("app-delivered-hello"); auto args = message->GetArgumentList(); args->SetString(0, run_); args->SetString(1, binding_); frame_->SendProcessMessage(PID_BROWSER, message); return true;
}
CefRefPtr<CefV8Value> Renderer::invoke(const char* method, const CefV8ValueList& args) {
  if (released_ || !context_ || !context_->IsValid() || !observer_ || !context_->Enter()) return nullptr;
  CefRefPtr<CefV8Value> result; auto function = observer_->GetValue(method); if (function && function->IsFunction()) result = function->ExecuteFunction(observer_, args); context_->Exit(); return result;
}
void Renderer::send(const std::string& text) {
  auto message = CefProcessMessage::Create("app-delivered-data"); auto v = message->GetArgumentList(); v->SetString(0, run_); v->SetString(1, binding_); v->SetString(2, nonce_); v->SetString(3, document_); v->SetString(4, text); v->SetString(5, std::to_string(++ipc_)); frame_->SendProcessMessage(PID_BROWSER, message);
}
bool Renderer::message(CefRefPtr<CefProcessMessage> message) {
  const auto name = message->GetName().ToString(); if (name != "app-delivered-grant" && name != "app-delivered-focus" && name != "app-delivered-ack" && name != "app-delivered-revoke" && name != "app-delivered-ime-end" && name != "app-delivered-ime-start" && name != "app-delivered-pause" && name != "app-delivered-capture-lost" && name != "app-delivered-capture-deadline") return false;
  auto a = message->GetArgumentList(); if (released_ || a->GetType(0) != VTYPE_STRING || a->GetString(0).ToString() != binding_) return true;
  if (name == "app-delivered-revoke") { invoke("stop", {}); failed_ = true; return true; }
  if (name == "app-delivered-ime-start") { invoke("compositionStart", {}); return true; }
  if (name == "app-delivered-pause") {
    // Serviced in this renderer task even while frames are held or after observation stopped.
    if (a->GetSize() != 4 || a->GetType(1) != VTYPE_STRING || a->GetType(2) != VTYPE_STRING || a->GetType(3) != VTYPE_BOOL || nonce_.empty()) return true;
    const auto commandId = a->GetString(1).ToString(); const auto revision = std::stod(a->GetString(2).ToString()); const bool paused = a->GetBool(3);
    auto result = invoke("pause", {CefV8Value::CreateString(commandId), CefV8Value::CreateDouble(revision), CefV8Value::CreateBool(paused)});
    if (!result || !(result->IsDouble() || result->IsInt() || result->IsUInt()) || result->GetDoubleValue() < 0) return true;
    const Json report{{"commandId", commandId}, {"revision", uint64_t(revision)}, {"paused", paused}, {"sequence", uint64_t(result->GetDoubleValue())}};
    auto m = CefProcessMessage::Create("app-delivered-applied"); auto v = m->GetArgumentList(); v->SetString(0, run_); v->SetString(1, binding_); v->SetString(2, nonce_); v->SetString(3, document_); v->SetString(4, report.dump()); v->SetString(5, ""); frame_->SendProcessMessage(PID_BROWSER, m);
    return true;
  }
  if (name == "app-delivered-ime-end") { if (a->GetSize() == 2 && a->GetType(1) == VTYPE_STRING) invoke("compositionEnd", {CefV8Value::CreateString(a->GetString(1))}); return true; }
  if (name == "app-delivered-capture-lost") { if (a->GetSize() == 3 && a->GetType(1) == VTYPE_STRING && a->GetType(2) == VTYPE_STRING) invoke("captureLost", {CefV8Value::CreateString(a->GetString(1)), CefV8Value::CreateDouble(std::stod(a->GetString(2).ToString()))}); return true; }
  if (name == "app-delivered-capture-deadline") { if (a->GetSize() == 2 && a->GetType(1) == VTYPE_STRING) invoke("captureDeadline", {CefV8Value::CreateString(a->GetString(1))}); return true; }
  if (name == "app-delivered-focus") { if (a->GetType(1) == VTYPE_BOOL) invoke("focus", {CefV8Value::CreateBool(a->GetBool(1))}); return true; }
  if (name == "app-delivered-ack") {
    if (a->GetSize() != 3 || a->GetType(1) != VTYPE_STRING || a->GetType(2) != VTYPE_BOOL || pending_.empty() || a->GetString(1).ToString() != std::to_string(pending_.front().first) || !a->GetBool(2)) {
      // A stopped observer must never look live: report the failure before going silent.
      invoke("stop", {}); if (!failed_ && !nonce_.empty()) send("{\"kind\":\"fault\",\"reason\":\"invalid-input\"}"); failed_ = true; return true;
    }
    pendingBytes_ -= pending_.front().second; pending_.pop_front(); return true;
  }
  if (!nonce_.empty() || a->GetSize() != 8 || a->GetType(6) != VTYPE_BOOL || a->GetType(7) != VTYPE_STRING) return true;
  for (int i = 1; i < 6; ++i) if (a->GetType(i) != VTYPE_STRING) return true;
  nonce_ = a->GetString(1).ToString(); document_ = a->GetString(2).ToString();
  invoke("start", {CefV8Value::CreateString(a->GetString(5)), CefV8Value::CreateBool(a->GetBool(6)), CefV8Value::CreateString(a->GetString(7))}); return true;
}
bool Renderer::Execute(const CefString& name, CefRefPtr<CefV8Value>, const CefV8ValueList& args, CefRefPtr<CefV8Value>& result, CefString&) {
  result = CefV8Value::CreateUndefined(); const auto current = CefV8Context::GetCurrentContext();
  if (released_ || failed_ || !context_ || !current || !current->IsSame(context_)) return true;
  if (name == "clock") { result = CefV8Value::CreateDouble(channel::hostTimeMs()); return true; }
  if (nonce_.empty()) return true;
  if (name == "fault") { failed_ = true; const auto why = args.size() == 1 && args[0]->IsString() ? args[0]->GetStringValue().ToString() : "producer-overflow"; const auto reason = why == "unsupported-pointer-mode" || why == "clock-discontinuity" || why == "ime-end-lost" || why == "capture-order-lost" ? why : "producer-overflow"; send(Json{{"kind", "fault"}, {"reason", reason}}.dump()); return true; }
  if (args.size() != 1 || !args[0]->IsString()) return true;
  auto value = args[0]->GetStringValue();
  if (value.length() > kEvent) { failed_ = true; send("{\"kind\":\"fault\",\"reason\":\"producer-overflow\"}"); return true; }
  auto text = value.ToString();
  if (text.size() > kEvent || pending_.size() >= 64 || pendingBytes_ + text.size() > kBytes) { failed_ = true; send("{\"kind\":\"fault\",\"reason\":\"producer-overflow\"}"); return true; }
  pendingBytes_ += text.size(); pending_.emplace_back(ipc_ + 1, text.size()); result = CefV8Value::CreateBool(true); send(text); return true;
}
void Renderer::release() {
  if (released_) return;
  invoke("stop", {});
  if (frame_ && !nonce_.empty()) { auto m = CefProcessMessage::Create("app-delivered-release"); auto v = m->GetArgumentList(); v->SetString(0, run_); v->SetString(1, binding_); v->SetString(2, nonce_); v->SetString(3, document_); v->SetString(4, ""); v->SetString(5, ""); frame_->SendProcessMessage(PID_BROWSER, m); }
  released_ = true; observer_ = nullptr; context_ = nullptr; frame_ = nullptr; pending_.clear();
}
} // namespace deliveredinput
