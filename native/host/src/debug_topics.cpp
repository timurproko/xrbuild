#include "debug_topics.h"

#include <algorithm>
#include <cmath>

#include "json_util.h"
#include "host_channel.h"
#include "status_report.h"

namespace debugtopics {

using nlohmann::json;

static std::string dumpJson(const json& j) { return j.dump(-1, ' ', false, json::error_handler_t::replace); }

static std::string inUseKey(size_t index) { return "inUse" + std::to_string(index + 1); }

std::string sessionDeclaration(const std::vector<std::string>& inUseLabels) {
  auto field = [](const std::string& key, const std::string& label, const char* unit) {
    json f{{"key", key}, {"label", label}};
    if (unit) f["unit"] = unit;
    return f;
  };
  json fields = json::array({field("uptime", "Uptime", "s"), field("appVersion", "Build version", nullptr),
                             field("clients", "Clients", nullptr),
                             field("handState", "Hand state", nullptr), field("handsHz", "Tracking, fps", nullptr),
                             field("hands", "Hands", nullptr), field("eyeSize", "Eye size", nullptr),
                             field("latencyMs", "Hand latency", "ms"),
                             field("frameGovernor", "Frame governor", nullptr)});
  for (size_t i = 0; i < inUseLabels.size() && i < kInUseMax; ++i) fields.push_back(field(inUseKey(i), inUseLabels[i], nullptr));
  return dumpJson(json{{"op", "declare"},
                       {"topic", "core.session"},
                       {"title", "Session"},
                       {"group", "Host"},
                       {"kind", "record"},
                       {"fields", fields}});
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

std::string sessionData(const HostStatus& s, double tMs, const std::string& appVersion) {
  json values;
  values["uptime"] = rounded(s.uptimeS, 10);
  values["appVersion"] = appVersion.empty() ? json(nullptr) : json(appVersion);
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
  for (size_t i = 0; i < s.inUse.size() && i < kInUseMax; ++i) values[inUseKey(i)] = s.inUse[i].empty() ? json(nullptr) : json(s.inUse[i]);
  return dumpJson(json{{"op", "data"}, {"topic", "core.session"}, {"t", rounded(tMs, 10)}, {"values", values}});
}

// The channel accepts string values of at most 200 characters; bytes bound characters from above.
static bool shownText(const json& value) {
  return value.is_string() && !value.get_ref<const std::string&>().empty() && value.get_ref<const std::string&>().size() <= 200;
}

void InputInUse::configure(const json& config, const std::vector<std::string>& providers) {
  std::lock_guard<std::mutex> lock(mutex_);
  entries_.clear();
  if (!config.is_object()) return;
  for (const auto& provider : providers) {
    const auto declared = config.find(provider);
    if (declared == config.end() || !declared->is_array()) continue;
    for (const auto& item : *declared) {
      if (entries_.size() >= kInUseMax) return;
      const auto label = item.is_object() ? item.find("label") : item.end();
      const auto lines = item.is_object() ? item.find("lines") : item.end();
      if (label == item.end() || !shownText(*label) || label->get_ref<const std::string&>().size() > 80 || lines == item.end() || !lines->is_object()) continue;
      Entry entry{provider, label->get<std::string>(), "", {}};
      for (auto line = lines->begin(); line != lines->end() && entry.lines.size() < 32; ++line)
        if (shownText(line.value())) entry.lines.emplace(line.key(), line.value().get<std::string>());
      if (!entry.lines.empty()) entries_.push_back(std::move(entry));
    }
  }
}

bool InputInUse::status(const std::string& provider, const std::string& text) {
  std::lock_guard<std::mutex> lock(mutex_);
  bool changed = false;
  for (auto& entry : entries_) {
    if (entry.provider != provider) continue;
    const auto line = entry.lines.find(text);
    if (line == entry.lines.end() || line->second == entry.value) continue;
    entry.value = line->second;
    changed = true;
  }
  return changed;
}

std::vector<std::string> InputInUse::labels() const {
  std::lock_guard<std::mutex> lock(mutex_);
  std::vector<std::string> labels;
  for (const auto& entry : entries_) {
    const bool shared = std::count_if(entries_.begin(), entries_.end(), [&](const Entry& other) { return other.label == entry.label; }) > 1;
    labels.push_back(shared ? entry.label + " (" + entry.provider + ")" : entry.label);
  }
  return labels;
}

std::vector<std::string> InputInUse::values() const {
  std::lock_guard<std::mutex> lock(mutex_);
  std::vector<std::string> values;
  for (const auto& entry : entries_) values.push_back(entry.value);
  return values;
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
