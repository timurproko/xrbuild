#pragma once
// The host's own debug topics (the channel side is channel::DebugTopics in host_channel.h):
//   core.session  kind record, published once a second while a client watches it, from the values of
//                 the @status line (uptime, clients, hand state, tracking rate, hand count, eye size, latency), the
//                 launch version, the frame-rate governor (page rate limit and its last change) and what the inputs
//                 report they use (InputInUse below)
//   core.cameras  kind images, declared with --camera-view=on; no data messages: the images travel as
//                 kDebugImage, and watching the topic switches the input provider's streams on
#include <string>
#include <functional>
#include <deque>
#include <map>
#include <mutex>
#include <set>
#include <vector>

#include <nlohmann/json.hpp>

struct HostStatus;

namespace debugtopics {

// Whether the input provider's image streams should run: only with --camera-view=on, and then when a
// kSetCameras asked for them or a client watches core.cameras.
inline bool cameraStreamWanted(bool cameraView, bool setCamerasWant, bool camerasWatched) {
  return cameraView && (setCamerasWant || camerasWatched);
}

// core.session; each in-use label (InputInUse::labels()) adds a field inUse1, inUse2, ... after the fixed ones.
std::string sessionDeclaration(const std::vector<std::string>& inUseLabels = {});
std::string camerasDeclaration();  // core.cameras, no fields
// `appVersion` is the validated launch version, empty when unknown; `tMs` is on the host clock.
std::string sessionData(const HostStatus& status, double tMs, const std::string& appVersion);

// The most in-use values one run shows.
constexpr size_t kInUseMax = 8;

// What the selected inputs report they use, such as the engine that runs a tracker's models. A plugin setting declares it
// (`inUse` in its manifest: a pattern over the input's status lines and the text it shows); the panel turns each
// declaration whose pattern lists fixed alternatives into the exact status lines and the text each one shows. The host
// only compares strings: it never compiles a pattern from a manifest, since its standard library is built without
// exceptions (json_util.h), where std::regex ends the process on a pattern it cannot compile.
class InputInUse {
 public:
  // `config`: {"<provider>": [{"label": "...", "lines": {"<status text>": "<shown text>"}}]}; read for `providers`
  // only, in their order, at most kInUseMax entries. Anything malformed is skipped.
  void configure(const nlohmann::json& config, const std::vector<std::string>& providers);
  // One status line from `provider`; true when it changed what a label shows.
  bool status(const std::string& provider, const std::string& text);
  // In configure order. A label two providers declare names its provider: "Hand model engine (tracker)".
  std::vector<std::string> labels() const;
  // In the order of labels(); empty until the input reported a line.
  std::vector<std::string> values() const;

 private:
  struct Entry {
    std::string provider, label, value;
    std::map<std::string, std::string> lines;
  };
  mutable std::mutex mutex_;
  std::vector<Entry> entries_;
};

// Manifest-only native publishers. configure() is called before starting provider threads.
// All callback arguments are owned strings; publish/watched may be called on any thread.
class PluginTopics {
 public:
  std::function<bool(const std::string&)> send;
  std::function<bool(const std::string&)> isWatched;
  std::function<void(const std::string&)> warn;
  void configure(const std::string& source, const std::string& id, const std::string& declarationsJson);
  void publish(const std::string& source, const std::string& local, const std::string& values, double nowMs);
  bool watched(const std::string& source, const std::string& local);
  uint64_t dropped(const std::string& source, const std::string& local);
 private:
  struct Topic { std::deque<double> sent; uint64_t drops = 0; };
  std::map<std::pair<std::string, std::string>, std::string> topics_;  // provider/local -> scoped name
  std::map<std::string, Topic> scoped_;  // one rate history and drop counter per wire topic
  std::set<std::string> warned_;
  std::mutex mutex_;
  void drop(Topic* topic, const std::string& key, const std::string& reason);
};

}  // namespace debugtopics
