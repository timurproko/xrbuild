#pragma once
// The host's own debug topics (the channel side is channel::DebugTopics in host_channel.h):
//   core.session  kind record, published once a second while a client watches it, from the values of
//                 the @status line (uptime, clients, hand state, tracking rate, hand count, eye size, latency) and the
//                 frame-rate governor (page rate limit and its last change)
//   core.cameras  kind images, declared with --camera-view=on; no data messages: the images travel as
//                 kDebugImage, and watching the topic switches the input provider's streams on
#include <string>
#include <functional>
#include <deque>
#include <map>
#include <mutex>
#include <set>

struct HostStatus;

namespace debugtopics {

// Whether the input provider's image streams should run: only with --camera-view=on, and then when a
// kSetCameras asked for them or a client watches core.cameras.
inline bool cameraStreamWanted(bool cameraView, bool setCamerasWant, bool camerasWatched) {
  return cameraView && (setCamerasWant || camerasWatched);
}

std::string sessionDeclaration();  // core.session
std::string camerasDeclaration();  // core.cameras, no fields
// core.session data from the values of the @status line, `tMs` on the host clock.
std::string sessionData(const HostStatus& status, double tMs);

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
