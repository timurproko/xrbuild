#include "debug_topics.h"

#include <cmath>

#include "json_util.h"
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
                                               field("handState", "Hand state", nullptr), field("handsHz", "Tracking rate", "Hz"),
                                               field("hands", "Hands", nullptr), field("eyeSize", "Eye size", nullptr),
                                               field("latencyMs", "Hand latency", "ms")})}});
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
  return dumpJson(json{{"op", "data"}, {"topic", "core.session"}, {"t", rounded(tMs, 10)}, {"values", values}});
}

}  // namespace debugtopics
