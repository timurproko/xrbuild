#include "providers.h"

#include <algorithm>
#include <type_traits>

#include "host_channel.h"

namespace providers {

Bridge::Bridge(std::string source, Sink* sink) : source_(std::move(source)), sink_(sink) {
  host_.size = sizeof(host_);
  host_.ctx = this;
  host_.log = &Bridge::log;
  host_.now_ms = &Bridge::nowMs;
  host_.publish_hands = &Bridge::publishHands;
  host_.set_input_status = &Bridge::setInputStatus;
  host_.publish_image = &Bridge::publishImage;
  host_.lifecycle = &Bridge::lifecycle;
  host_.publish_debug = &Bridge::publishDebug;
  host_.debug_watched = &Bridge::debugWatched;
  if (sink_->handTiming) {
    host_.hand_timing_active = &Bridge::handTimingActive;
    host_.hand_timing_v1 = &Bridge::handTiming;
  }
}

void XRB_CALL Bridge::log(void* ctx, int32_t level, const char* text) {
  auto* b = (Bridge*)ctx;
  if (b->sink_->log) b->sink_->log(b->source_, level, text ? text : "");
}
double XRB_CALL Bridge::nowMs(void*) { return channel::hostTimeMs(); }
void XRB_CALL Bridge::publishHands(void* ctx, const XrbHandFrame* frame) {
  auto* b = (Bridge*)ctx;
  if (!frame) return;
  if (b->sink_->timedHands) {
    const uint32_t set = frame->size >= sizeof(XrbTimedHandFrame) ? reinterpret_cast<const XrbTimedHandFrame*>(frame)->set_id : 0;
    b->sink_->timedHands(*frame, set);
  } else if (b->sink_->hands) b->sink_->hands(*frame);
}
int32_t XRB_CALL Bridge::handTimingActive(void* ctx) {
  auto* b = (Bridge*)ctx;
  return b->sink_->handTimingActive && b->sink_->handTimingActive();
}
void XRB_CALL Bridge::handTiming(void* ctx, const XrbHandTimingV1* event) {
  auto* b = (Bridge*)ctx;
  if (event && event->size >= sizeof(XrbHandTimingV1)) b->sink_->handTiming(*event);
}
void XRB_CALL Bridge::setInputStatus(void* ctx, int32_t state, float hz, const char* text) {
  auto* b = (Bridge*)ctx;
  if (b->sink_->inputStatus) b->sink_->inputStatus(state, hz, text ? text : "");
}
void XRB_CALL Bridge::publishImage(void* ctx, const XrbImage* image) {
  auto* b = (Bridge*)ctx;
  if (image && b->sink_->image) b->sink_->image(*image);
}
void XRB_CALL Bridge::lifecycle(void* ctx, int32_t event, const char* json) {
  auto* b = (Bridge*)ctx;
  if (b->sink_->lifecycle) b->sink_->lifecycle(event, json ? json : "");
}

void XRB_CALL Bridge::publishDebug(void* ctx, const char* topic, const char* json) {
  auto* b = (Bridge*)ctx;
  if (!topic || !json || !b->sink_->debug) return;
  // Bound reads/copies even before parsing. The publisher counts oversized values as drops.
  const size_t topicSize = strnlen(topic, channel::kDebugMaxTopicName + 1);
  if (topicSize > channel::kDebugMaxTopicName) return;
  const size_t size = strnlen(json, channel::kDebugMaxPayload + 1);
  b->sink_->debug(b->source_, std::string(topic, topicSize), std::string(json, size));
}
int32_t XRB_CALL Bridge::debugWatched(void* ctx, const char* topic) {
  auto* b = (Bridge*)ctx;
  if (!topic || strnlen(topic, channel::kDebugMaxTopicName + 1) > channel::kDebugMaxTopicName) return 0;
  return b->sink_->debugWatched && b->sink_->debugWatched(b->source_, topic) ? 1 : 0;
}

template <class Api>
static constexpr size_t requiredApiSize() {
  if constexpr (std::is_same_v<Api, XrbInputApi>) return offsetof(XrbInputApi, page_frame_done);  // ABI 1.4 added it
  else return sizeof(Api);
}

template <class Api>
static bool create(int role, const std::string& name, plugins::Catalog& catalog, const std::string& configJson, Sink* sink,
                   Handle<Api>* out, std::string* error) {
  out->reset();
  void* createFn = nullptr;
  for (const BuiltinEntry& b : builtinRegistry())
    if (b.role == role && name == b.name) createFn = b.create, out->builtin = true;
  if (!createFn) {
    const plugins::Plugin* p = catalog.find(role, name);
    if (!p) {
      std::string names;
      for (const BuiltinEntry& b : builtinRegistry())
        if (b.role == role) names += std::string(names.empty() ? "" : ", ") + b.name;
      const std::string fromPlugins = catalog.names(role);
      if (fromPlugins != "none found") names += (names.empty() ? "" : ", ") + fromPlugins;
      *error = std::string("no ") + plugins::roleName(role) + " provider named \"" + name + "\" (available: " +
               (names.empty() ? "none" : names) + ")";
      return false;
    }
    HMODULE m = catalog.load(*p, error);
    if (!m) return false;
    createFn = (void*)plugins::providerCreateExport(m, role);
    if (!createFn) {
      *error = "plugin " + name + " has no " + plugins::roleName(role) + " create export";
      return false;
    }
  }
  out->name = name;
  out->bridge = std::make_unique<Bridge>(name, sink);
  const Api* api = nullptr;
  void* self = ((CreateFn<Api>)createFn)(out->bridge->host(), configJson.c_str(), &api);
  if (!self || !api) {
    *error = std::string(plugins::roleName(role)) + " provider " + name + " could not be created (see its log lines)";
    out->bridge.reset();
    return false;
  }
  // A table written before an appended member (an older minor ABI) is shorter than this host's struct and still valid.
  if (api->size < requiredApiSize<Api>() || !api->destroy) {
    *error = std::string(plugins::roleName(role)) + " provider " + name + " has an incomplete function table";
    // A truncated table cannot safely expose its destroy field. The rejected plugin is trusted code,
    // not a memory sandbox; a session process contains its allocation until process exit.
    if (api->size >= requiredApiSize<Api>() && api->destroy) api->destroy(self);
    out->bridge.reset();
    return false;
  }
  if constexpr (std::is_same_v<Api, XrbInputApi>) {
    if (!api->start || !api->stop) {
      *error = "input provider " + name + " has an incomplete lifecycle table";
      api->destroy(self); out->bridge.reset(); return false;
    }
  }
  out->self = self;
  out->api = api;
  return true;
}

bool createInput(const std::string& name, plugins::Catalog& catalog, const std::string& configJson, Sink* sink, Input* out,
                 std::string* error) {
  return create(XRB_ROLE_INPUT, name, catalog, configJson, sink, out, error);
}
bool createDisplay(const std::string& name, plugins::Catalog& catalog, const std::string& configJson, Sink* sink, Display* out,
                   std::string* error) {
  return create(XRB_ROLE_DISPLAY, name, catalog, configJson, sink, out, error);
}
bool createPlatform(const std::string& name, plugins::Catalog& catalog, const std::string& configJson, Sink* sink, Platform* out,
                    std::string* error) {
  return create(XRB_ROLE_PLATFORM, name, catalog, configJson, sink, out, error);
}

bool hasPageFrameDone(const Input& input) {
  return input && input.api->size >= offsetof(XrbInputApi, page_frame_done) + sizeof(input.api->page_frame_done) &&
         input.api->page_frame_done != nullptr;
}

bool startInput(Input& input, Sink& sink) {
  if (!input) return false;
  if (input.api->start(input.self) == 0) return true;
  const std::string why = input.error();
  if (sink.inputStatus)
    sink.inputStatus(XRB_INPUT_FAILED, 0.0f, "input " + input.name + " failed to start" + (why.empty() ? "" : ": " + why));
  return false;
}

bool openDisplay(const std::string& name, const std::string& fallback, plugins::Catalog& catalog,
                 const std::function<std::string(const std::string&)>& configFor, Sink* sink, Display* out,
                 XrbDisplayInfo* info, std::string* error) {
  auto tryOne = [&](const std::string& n, std::string* why) {
    *info = XrbDisplayInfo{};
    info->size = sizeof(XrbDisplayInfo);
    if (!createDisplay(n, catalog, configFor(n), sink, out, why)) return false;
    if (out->api->open(out->self, info) == 0) return true;
    const std::string e = out->error();
    *why = "display " + n + " failed to open" + (e.empty() ? "" : ": " + e);
    out->reset();
    return false;
  };
  if (tryOne(name, error)) return true;
  if (fallback.empty() || fallback == name) return false;
  if (sink->log) sink->log("host", XRB_LOG_WARN, *error + " - falling back to display " + fallback);
  std::string second;
  if (tryOne(fallback, &second)) return true;
  *error += "; fallback: " + second;
  return false;
}

std::vector<plugins::Builtin> builtins() {
  std::vector<plugins::Builtin> out;
  for (const BuiltinEntry& b : builtinRegistry()) out.push_back({b.role, b.name, b.description});
  return out;
}

}  // namespace providers
