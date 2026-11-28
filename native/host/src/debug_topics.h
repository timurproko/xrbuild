#pragma once
// The host's own debug topics (the channel side is channel::DebugTopics in host_channel.h):
//   core.session  kind record, published once a second while a client watches it, from the values of
//                 the @status line (uptime, clients, hand state, tracking rate, hand count, eye size, latency)
//   core.cameras  kind images, declared with --camera-view=on; no data messages: the images travel as
//                 kDebugImage, and watching the topic switches the input provider's streams on
#include <string>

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

}  // namespace debugtopics
