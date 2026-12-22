#include "debug_topics.h"

#include <cmath>

#include "json_util.h"
#include "host_channel.h"
#include "status_report.h"

namespace debugtopics {

using nlohmann::json;

static std::string dumpJson(const json& j) { return j.dump(-1, ' ', false, json::error_handler_t::replace); }

std::string sessionDeclaration() {
  auto field = [](const char* key, const char* label, const char* unit) {
    json f{{"key", key}, {"label", label}};
    if (unit) f["unit"] = unit;
    return f;
  };
  return dumpJson(json{{"op", "declare"},
                       {"topic", "core.session"},
                       {"title", "Session"},
                       {"group", "Host"},
                       {"kind", "record"},
                       {"fields", json::array({field("uptime", "Uptime", "s"), field("clients", "Clients", nullptr),
                                               field("handState", "Hand state", nullptr), field("handsHz", "Tracking, fps", nullptr),
                                               field("hands", "Hands", nullptr), field("eyeSize", "Eye size", nullptr),
                                               field("latencyMs", "Hand latency", "ms"),
                                               field("pageFpsCap", "Page rate limit", "fps"),
                                               field("frameGovernor", "Frame governor", nullptr)})}});
}

std::string camerasDeclaration() {
  return dumpJson(json{{"op", "declare"},
                       {"topic", "core.cameras"},
                       {"title", "Cameras"},
                       {"group", "Input"},
                       {"kind", "images"},
                       {"fields", json::array()}});
}

static json rounded(double v, double scale) {
  if (!std::isfinite(v)) return nullptr;
  return std::round(v * scale) / scale;
}

std::string sessionData(const HostStatus& s, double tMs) {
  json values;
  values["uptime"] = rounded(s.uptimeS, 10);
  values["clients"] = s.clients;
  values["handState"] = s.handState;
  values["handsHz"] = rounded(s.handsHz, 10);
  values["hands"] = s.handCount;
  if (s.pageSeen && s.page.eyeW > 0 && s.page.eyeH > 0)
    values["eyeSize"] = std::to_string(s.page.eyeW) + "x" + std::to_string(s.page.eyeH);
  else
    values["eyeSize"] = nullptr;
  values["latencyMs"] = s.pageSeen ? rounded(s.page.latencyMs, 10) : json(nullptr);
  values["pageFpsCap"] = s.pageFpsCap > 0 ? json(s.pageFpsCap) : json(nullptr);
  values["frameGovernor"] = s.governor.empty() ? json(nullptr) : json(s.governor);
  return dumpJson(json{{"op", "data"}, {"topic", "core.session"}, {"t", rounded(tMs, 10)}, {"values", values}});
}

void PluginTopics::configure(const std::string& source, const std::string& id, const std::string& text) {
  std::lock_guard<std::mutex> lock(mutex_);
  const auto declarations = json::parse(text, nullptr, false);
  if (!declarations.is_array() || id.empty() || id.find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789_-") != std::string::npos) return;
  channel::DebugTopics validator;
  for (auto declaration : declarations) {
    if (!declaration.is_object()) continue;
    const std::string local = jsonOr(declaration, "topic", "");
    if (local.empty()) continue;
    const std::string scoped = "plugin." + id + "." + local;
    declaration["topic"] = scoped;
    declaration["op"] = "declare";
    const std::string message = dumpJson(declaration);
    const auto result = validator.accept(message, false);
    if (result.kind != channel::DebugResult::kDeclared) { drop(nullptr, scoped, result.reason); continue; }
    if (send && !send(message)) { drop(nullptr, scoped, "declaration-rejected"); continue; }
    topics_[{source, local}] = scoped;
    scoped_.try_emplace(scoped);  // another provider of this manifest must not reset its budget
  }
}
void PluginTopics::drop(Topic* topic, const std::string& key, const std::string& reason) {
  if (topic) ++topic->drops;
  if (warned_.size() < 512 && warned_.insert(key + " " + reason).second && warn) warn(key + ": " + reason);
}
void PluginTopics::publish(const std::string& source, const std::string& local, const std::string& values, double nowMs) {
  std::lock_guard<std::mutex> lock(mutex_);
  const auto it = topics_.find({source, local});
  if (it == topics_.end()) { drop(nullptr, source + "." + local, "undeclared"); return; }
  const std::string& key = it->second;
  auto& topic = scoped_.at(key);
  if (values.size() > channel::kDebugMaxPayload) { drop(&topic, key, "too-large"); return; }
  if (!isWatched || !isWatched(key)) return;  // accepted, discarded: no stale unwatched value
  // Provider threads can sample the clock before acquiring this lock, then arrive out of order.
  // Never reset a shared budget for an older timestamp.
  if (!topic.sent.empty() && nowMs < topic.sent.back()) nowMs = topic.sent.back();
  while (!topic.sent.empty() && nowMs - topic.sent.front() >= 1000) topic.sent.pop_front();
  if (topic.sent.size() >= 30) { drop(&topic, key, "rate-limit"); return; }
  const auto value = json::parse(values, nullptr, false);
  if (!value.is_object()) { drop(&topic, key, "bad-data"); return; }
  const std::string message = dumpJson(json{{"op", "data"}, {"topic", key}, {"t", nowMs}, {"values", value}});
  if (message.size() > channel::kDebugMaxPayload) { drop(&topic, key, "too-large"); return; }
  if (send && send(message)) topic.sent.push_back(nowMs);
  else drop(&topic, key, "bad-data");
}
bool PluginTopics::watched(const std::string& source, const std::string& local) {
  std::lock_guard<std::mutex> lock(mutex_);
  const auto it = topics_.find({source, local});
  return it != topics_.end() && isWatched && isWatched(it->second);
}
uint64_t PluginTopics::dropped(const std::string& source, const std::string& local) {
  std::lock_guard<std::mutex> lock(mutex_);
  const auto it = topics_.find({source, local});
  return it == topics_.end() ? 0 : scoped_.at(it->second).drops;
}

}  // namespace debugtopics
