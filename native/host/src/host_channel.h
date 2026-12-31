#pragma once
// Loopback WebSocket server that streams binary messages to the page
// (eye poses, hands, status) and receives the page's heartbeats.
//
// Freshness over completeness: for every message type each client keeps only
// the newest unsent message, so a stalled page never receives a backlog. Debug topics
// (kDebug, see DebugTopics below) are kept per topic instead: the newest declaration and the newest
// data of each topic, data only for the clients that watch the topic.
// Clients must connect to ws://127.0.0.1:<port>/?token=<token>.
#include <winsock2.h>

#include <algorithm>
#include <atomic>
#include <condition_variable>
#include <cstdint>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <set>
#include <string>
#include <thread>
#include <utility>
#include <vector>

#include "xrb_plugin.h"

namespace channel {

// Wire format (little endian), common 16-byte header:
//   u8 type, u8 version, u16 reserved, u32 seq, f64 hostTimeMs (QueryPerformanceCounter clock)
// Version 2 (plugins): capabilities in the hands header, neutral input states, labelled debug images.
enum MessageType : uint8_t {
  kEyes = 1,      // f32 left[3], f32 right[3], u8 stale, u8 pad[3]
  kHands = 2,     // see encodeHands
  kStatus = 3,    // see encodeStatus
  kView = 4,      // u8 stereo (1: page is side by side, 2 x width), u8 switchable (a session runs), u16 eyeW, u16 eyeH,
                  // u16 shownEyeW (see shownEyeWidth; older hosts end the message after eyeH)
  kPlatform = 5,  // v2: utf8 JSON {"name": "<platform provider or empty>", "params": {...}}: the station's
                  // configure parameters, sent at start and after every configure
  kProjection = 6, // u8 orthographic: managed app camera projection, retained for later page connections
  kDebug = 9,      // utf8 JSON, a debug topic message (see DebugTopics): "declare" (replayed to later
                   // connections), "data" (only to clients watching the topic) or "watched" (the union of
                   // all watch lists, retained); at most 16384 bytes
  // Debug images (--camera-view=on): the input provider's streams, one type per stream so each keeps
  // its newest frame: type = kDebugImage + stream (see encodeImage).
  kDebugImage = 10,  // 10..17: streams 0..7
  kDebugOverlay = 18, // u8 visible: host-owned overlay state, starts hidden; retained for reconnects
  kPause = 19,        // u8 paused: the page holds its frame loop while 1; starts 0, retained for reconnects
                      // (never 1 for a run whose delivered-input observer applies Pause itself)
  kPauseApplied = 20, // utf8 JSON: an applied/refused/status result of kSetAppliedPause (see deliveredinput::Browser)
  kDisplay = 26,      // displaydelay::Payload, after every presented frame: copy-to-vblank median and the newest copy times
  kPageFrame = 100,  // page -> host: f64 pageTimeMs, f32 fps
  kSetView = 101,    // page -> host: u8 stereo  asks for 3D (1) or 2D (0); the host answers with kView
  kSetCameras = 102, // control panel -> host: u8 enabled; stream input debug images without restarting
  kSetProjection = 103, // control panel -> host: u8 orthographic; the host answers with kProjection
  kSetPause = 107,      // control panel -> host: u8 paused; the host answers with kPause
  kSetAppliedPause = 108,    // control panel -> host: utf8 JSON command bound to run/document/source/id/revision, plus
                             // authority; without it there is no effect and no reply
  kAppliedPauseStatus = 109, // control panel -> host: utf8 JSON {authority, commandId?}; answered with kPauseApplied to
                             // the sender only (without commandId: the current document and applied state)
  kDebugControl = 106,  // client -> host: utf8 JSON, "watch" (replaces this client's watch list) or a page's
                        // own "declare" / "data" (app.* and core.* topics); handled by the Server itself
};
constexpr uint8_t kVersion = 2;

// One eye's width as the window shows it, in page pixels. The presenter stretches the whole page over the window's client
// area (half of it for a mono view on a display that shows the left half), so a page eye wider than its share is squeezed.
// Never wider than the page's eye: a window larger than the page enlarges it instead. The page draws only this width
// when the app asks for Eye width Panel.
inline int shownEyeWidth(int clientW, int eyeW, bool stereo, bool leftHalfMono) {
  const int share = stereo ? clientW / 2 : leftHalfMono ? clientW / 2 : clientW;
  return share < 1 ? eyeW : (std::min)(share, eyeW);
}
// The page eye of a display that leaves the page size to the window (XrbDisplayInfo::eye_width 0) is the window's client
// area, and a resized window resizes it: the presenter stretches the page over the client area, so a page kept at its
// first size would draw every circle as an oval in a window of another shape. A display with its own eye size, an
// --eye-res override, side by side 3D and a minimized window (no client area) keep the eye they have. True when `eye` changed.
struct EyeSize { int width, height; };
inline bool followWindowEye(int clientW, int clientH, bool displaySizesEye, bool eyeOverride, bool stereo, EyeSize& eye) {
  if (displaySizesEye || eyeOverride || stereo || clientW <= 0 || clientH <= 0) return false;
  if (eye.width == clientW && eye.height == clientH) return false;
  eye = {clientW, clientH};
  return true;
}
constexpr size_t kPageBatchBytes = 16 * 1024 * 1024;  // independent of the 2 MiB mesh-packet cap
constexpr int kDebugStreams = 8;

double hostTimeMs();  // QPC in milliseconds; identical in every process on this machine

struct Header {
  uint8_t type, version;
  uint16_t reserved;
  uint32_t seq;
  double hostTimeMs;
};
static_assert(sizeof(Header) == 16, "wire header must stay 16 bytes");

// ---- Debug topics (kDebug / kDebugControl): the part without sockets or locks.
//
// A publisher (the host itself, or a channel client) declares a topic and sends data for it; a client
// that wants a topic's data watches it. The Server keeps the newest declaration and the newest data per
// topic, replays the declarations to a client that connects later, forwards data only to the clients
// that watch the topic and tells every client the union of all watch lists ("watched"), so publishers
// sample a topic only while somebody looks at it.
//
// Every message is a UTF-8 JSON object, forwarded verbatim after validation:
//   {"op":"declare","topic":"core.frame","title":"Frame","group":"Performance","kind":"metrics","fields":[...]}
//   {"op":"data","topic":"core.frame","t":123456.7,"values":{"fps":54,"frameMs":18.6}}
//   {"op":"watch","topics":["core.frame"]}       client -> host only
//   {"op":"watched","topics":["core.frame"]}     host -> clients only (sorted union, retained)
// Topic names: core.* / app.* / plugin.<id>.*, lower-case alphanumeric/dash/underscore segments,
// at most 64 characters. Only host-side publishers may declare or send plugin.* values.
constexpr size_t kDebugMaxPayload = 16384;  // bytes of one debug JSON message
constexpr size_t kDebugMaxTopics = 64;      // declared topics, including the reserved core names below
// Keep these slots available even when plugins/apps declare first; Frame arrives from the SDK later.
inline constexpr const char* kDebugReservedCoreTopics[] = {
  "core.session", "core.cameras", "core.frame", "core.machine", "core.system", "core.renderer"};
constexpr size_t kDebugMaxWatch = 64;       // names in one watch list
constexpr size_t kDebugMaxTopicName = 64;

bool validDebugTopic(const std::string& topic);  // the topic name rule above (namespace included)

// What DebugTopics::accept did with one message.
struct DebugResult {
  enum Kind { kRejected, kDeclared, kData, kWatch } kind = kRejected;
  std::string topic;                // declare / data: the topic ("" when there is none)
  std::string reason;               // kRejected: malformed, too-large, bad-op, namespace, bad-topic, bad-kind,
                                    // bad-declaration, too-many-topics, bad-data, undeclared
  std::vector<std::string> topics;  // kWatch: the valid names, sorted, without duplicates, at most kDebugMaxWatch
  bool logRejection = false;        // kRejected: the first time for this topic and reason
};

// The Server owns one and calls it under its own lock; tests drive it directly.
class DebugTopics {
 public:
  // Validates one message from a publisher or a client. A valid declare or data message is retained
  // (newest per topic); a watch message is only parsed (setWatch applies it to a client).
  // `allowWatch` is false for host-side messages, which may also publish plugin.* topics.
  DebugResult accept(const std::string& json, bool allowWatch = true);

  // Replaces a client's whole watch list. True when the union of all lists changed.
  // `added` (optional) receives the topics this client did not watch before.
  bool setWatch(uint64_t client, const std::vector<std::string>& topics, std::vector<std::string>* added = nullptr);
  bool removeClient(uint64_t client);  // a client that disconnects watches nothing; true when the union changed

  bool watched(const std::string& topic) const;  // somebody watches it
  bool clientWatches(uint64_t client, const std::string& topic) const;
  std::vector<std::string> watchedTopics() const;  // the sorted union
  std::string watchedJson() const;                 // {"op":"watched","topics":[...]}

  // Newest declaration per topic as {topic, json}, in topic order.
  std::vector<std::pair<std::string, std::string>> declarations() const;
  const std::string* latestData(const std::string& topic) const;  // nullptr: no data yet
  size_t topicCount() const { return declarations_.size(); }

 private:
  DebugResult reject(const std::string& topic, const std::string& reason);
  std::map<std::string, std::string> declarations_, data_;
  std::map<uint64_t, std::set<std::string>> watches_;
  std::set<std::string> logged_;  // "<reason> <topic>" already logged
};

class Server {
 public:
  // Called on a reader thread for every binary message from a page.
  std::function<void(const uint8_t* data, size_t size)> onMessage;
  // Optional headless-session mode: no credentials in URL, exact browser Origin, first-message
  // authentication, one receiver and consumption-acknowledged newest-frame delivery.
  std::string sessionToken, sessionOrigin;
  // Selected by an owned session, never a page URL; existing observer defaults remain unchanged.
  std::string sessionPath = "/hands";
  size_t sessionIncomingMaxBytes = 16384;
  // Optional stronger first-message binding for a separate ordered observer connection.
  std::string sessionAuthentication;
  // Produces one complete channel message only after the previous message is acknowledged.
  // Separate from publish()/pending/lastFrames_: never coalesces or retains a pose.
  std::function<std::vector<uint8_t>()> orderedNext;
  uint8_t sessionFrameType = 21;
  std::function<void()> onDisconnect;

  // Native page adapter. Handles never enter JS and remain document-owned.
  struct Client;
  std::shared_ptr<Client> openPage();
  void closePage(const std::shared_ptr<Client>& client);
  void waitPage(const std::shared_ptr<Client>& client, const std::atomic<bool>& active);
  std::vector<std::vector<uint8_t>> pageExchange(const std::shared_ptr<Client>& client, const std::vector<std::vector<uint8_t>>& incoming, bool drain = true, bool seed = false);

  ~Server();
  // Binds 127.0.0.1 on a free port and starts accepting. Returns false on failure.
  bool start();
  void stop();
  std::string url() const;  // ws://127.0.0.1:<port>/?token=<token>
  int clientCount() const { return (int)clientCount_.load(); }

  // The connection whose message onMessage is handling: valid only during that call on its reader thread, empty
  // elsewhere. Lets a handler answer the sender alone (sendTo) instead of broadcasting.
  std::weak_ptr<void> sender() const;
  // Queues one message for one connection only: never retained, never shown to any other client. False when gone.
  bool sendTo(const std::weak_ptr<void>& to, MessageType type, const void* payload, size_t size);
  // Queues `payload` (header excluded) as the newest message of `type` for all clients.
  // Returns the complete message (header + payload) as sent, e.g. for recording.
  std::vector<uint8_t> publish(MessageType type, const void* payload, size_t size);

  // Debug topics (not in session mode). Publishes one of the host's own "declare" or "data" messages
  // (core.* or scoped plugin.* topics); false when it is invalid (logged once per topic and reason) or in session mode.
  bool publishDebug(const std::string& json);
  // Whether any connected client watches `topic`: publishers sample a topic only while it is watched.
  bool debugWatched(const std::string& topic) const;
  // Called (on a channel thread, outside the channel's locks, one call at a time) after the union of
  // the clients' watch lists changed, with the current sorted union.
  std::function<void(const std::vector<std::string>& topics)> onDebugWatch;

 private:
  void acceptLoop();
  void serve(std::shared_ptr<Client> c);
  std::vector<uint8_t> frame(MessageType type, const void* payload, size_t size);
  // Validates and routes one debug message from `from` (nullptr: the host). Sets *watchChanged when
  // the watched union changed (the caller then calls notifyDebugWatch outside the lock).
  DebugResult acceptDebug(const std::shared_ptr<Client>& from, const std::string& json, bool* watchChanged);
  void broadcastWatchedLocked();  // clientsMutex_ held
  void notifyDebugWatch();
  SOCKET listen_ = INVALID_SOCKET;
  int port_ = 0;
  std::string token_;
  std::thread acceptThread_;
  std::atomic<bool> running_{false};
  std::atomic<int> clientCount_{0};
  mutable std::mutex clientsMutex_;
  std::vector<std::shared_ptr<Client>> clients_;
  std::map<uint8_t, std::vector<uint8_t>> lastFrames_;  // newest frame per type, for pages that connect later
  DebugTopics debug_;                      // under clientsMutex_
  std::vector<uint8_t> debugWatchedFrame_;              // the current "watched" message, under clientsMutex_
  uint64_t nextClientId_ = 0;                           // under clientsMutex_
  std::mutex debugWatchMutex_;                          // one onDebugWatch call at a time
  std::atomic<uint32_t> seq_{0};
};

// Payloads (header excluded) for provider data.
// kHands: f64 captureTimeMs, f32 trackingHz, u8 count, u8 capabilities (XRB_CAP_*), u8 pad[2],
// then count x 456-byte XrbHand.
std::vector<uint8_t> encodeHands(const XrbHandFrame& frame);
// The highest joint score acquisition admits. The ABI asks for 0..1, but a real tracker reported up to 1.04 on the
// Oct 8 2026 rig recording; such scores pass unchanged. A larger one still means a malformed or differently scaled
// tracker. The JavaScript checks of the same frames use the same ceiling: MAX_HAND_SCORE in
// packages/control-panel/ui/services/hands-stream.js, packages/runtime/src/recorded-input.ts and
// embedded/plugins/hand-recorder/format.mjs.
constexpr float kMaxHandScore = 1.25f;
// kStatus: u8 state (XRB_INPUT_*: starting, running, needs-setup, device-missing, failed), u8 pad[3],
// f32 trackingHz, u16 textLen, utf8 text.
std::vector<uint8_t> encodeStatus(int state, float trackingHz, const std::string& text);
// kDebugImage + stream: u8 stream, u8 format (XRB_IMAGE_*), u8 boxes, u8 labelLen, u16 width, height (sent size),
// u16 fullWidth, fullHeight (the boxes' pixel space), labelLen bytes of utf8 label,
// boxes x {f32 x, y, w, h, score}, then tightly packed pixels (Y8: 1 byte, RGB8: 3 bytes each).
// Returns false for a stream the channel has no message type for (>= kDebugStreams).
bool encodeImage(const XrbImage& image, std::vector<uint8_t>* payload, MessageType* type);

// RFC 6455 helpers, exposed for tests.
std::string acceptKey(const std::string& secWebSocketKey);
std::vector<uint8_t> encodeBinaryFrame(const uint8_t* data, size_t size);

}  // namespace channel
