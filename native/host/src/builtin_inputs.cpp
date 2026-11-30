// Built-in inputs that need no device:
//   replay     plays a .hands recording (any provider's, see --record-hands=) at its recorded timing
//              config: file (path), loop (bool, default false)
//   simulated  scripted hands for tests and development: a hand circling in front of the panel that
//              pinches every 3 s. config: hands (1 or 2, default 1), rateHz (default 60)
#include <algorithm>
#include <iterator>
#include <windows.h>

#include <atomic>
#include <cmath>
#include <cstring>
#include <string>
#include <thread>
#include <vector>

#include "hand_recording.h"
#include "host_channel.h"
#include "json_util.h"
#include "log.h"
#include "providers.h"

namespace providers {
namespace {
const char* XRB_CALL noneError(void*) { return ""; }
int32_t XRB_CALL noneStart(void*) { return 0; }
void XRB_CALL noneStop(void*) {}
void XRB_CALL noneDestroy(void*) {}
const XrbInputApi kNone = {sizeof(XrbInputApi), noneError, noneStart, noneStop, noneDestroy};
int noneHandle;
void* XRB_CALL createNone(const XrbHost*, const char*, const XrbInputApi** api) { *api = &kNone; return &noneHandle; }

// Sleeps until host time `dueMs` or until `running` drops. False when stopped.
bool waitUntil(double dueMs, const std::atomic<bool>& running) {
  for (;;) {
    if (!running) return false;
    const double left = dueMs - channel::hostTimeMs();
    if (left <= 0) return true;
    if (left > 2) Sleep((DWORD)(left - 1));
    else SwitchToThread();
  }
}

// ---- replay

struct Replay {
  const XrbHost* host;
  nlohmann::json cfg;
  std::vector<std::vector<uint8_t>> messages;
  std::thread thread;
  std::atomic<bool> running{false};
  std::string error;
};

const char* XRB_CALL replayError(void* self) { return ((Replay*)self)->error.c_str(); }

void replayOne(Replay* r, const std::vector<uint8_t>& m, double shiftMs) {
  if (m.size() < 16) return;
  const uint8_t type = m[0], version = m[1];
  const uint8_t* p = m.data() + 16;
  const size_t n = m.size() - 16;
  if (type == channel::kHands && n >= 16) {
    XrbHandFrame f{};
    f.size = sizeof(f);
    memcpy(&f.capture_time_ms, p, 8);
    memcpy(&f.tracking_hz, p + 8, 4);
    f.count = p[12];
    if (n < 16 + (size_t)f.count * sizeof(XrbHand)) return;
    f.capture_time_ms += shiftMs;  // keeps the recorded capture-to-delivery latency
    // Version 1 recordings predate capabilities: their only provider filled every optional field.
    f.capabilities = version >= 2 ? p[13] : (XRB_CAP_PINCH | XRB_CAP_GRAB | XRB_CAP_PALM);
    f.hands = reinterpret_cast<const XrbHand*>(p + 16);
    r->host->publish_hands(r->host->ctx, &f);
  } else if (type == channel::kStatus && n >= 10) {
    float hz;
    uint16_t len;
    memcpy(&hz, p + 4, 4);
    memcpy(&len, p + 8, 2);
    const std::string text((const char*)p + 10, (std::min)((size_t)len, n - 10));
    r->host->set_input_status(r->host->ctx, p[0], hz, text.c_str());
  }
}

int32_t XRB_CALL replayStart(void* self) {
  auto* r = (Replay*)self;
  const std::string file = jsonOr(r->cfg, "file", "");
  if (file.empty()) {
    r->error = "no recording given (set plugins.replay.file, e.g. --plugin.replay.file=out\\touch.hands)";
    return 1;
  }
  r->messages.clear();
  if (!readHandRecording(widen(file), &r->messages) || r->messages.empty()) {
    r->error = "cannot read the recording " + file;
    return 1;
  }
  const bool loop = jsonOr(r->cfg, "loop", false);
  r->running = true;
  r->thread = std::thread([r, loop, file] {
    const std::string msg = "replaying " + file + " (" + std::to_string(r->messages.size()) + " messages" + (loop ? ", looped)" : ")");
    r->host->log(r->host->ctx, XRB_LOG_INFO, msg.c_str());
    do {
      double first;
      memcpy(&first, r->messages[0].data() + 8, 8);
      const double shift = channel::hostTimeMs() - first;
      for (const std::vector<uint8_t>& m : r->messages) {
        double t;
        memcpy(&t, m.data() + 8, 8);
        if (!waitUntil(t + shift, r->running)) return;
        replayOne(r, m, shift);
      }
    } while (loop && r->running);
    r->host->log(r->host->ctx, XRB_LOG_INFO, "replay finished");
  });
  return 0;
}

void XRB_CALL replayStop(void* self) {
  auto* r = (Replay*)self;
  r->running = false;
  if (r->thread.joinable()) r->thread.join();
}
void XRB_CALL replayDestroy(void* self) {
  replayStop(self);
  delete (Replay*)self;
}
const XrbInputApi kReplay = {sizeof(XrbInputApi), replayError, replayStart, replayStop, replayDestroy};
void* XRB_CALL createReplay(const XrbHost* host, const char* config, const XrbInputApi** api) {
  *api = &kReplay;
  return new Replay{host, jsonObject(config)};
}

// ---- simulated

struct Simulated {
  const XrbHost* host;
  nlohmann::json cfg;
  std::thread thread;
  std::atomic<bool> running{false};
};

const char* XRB_CALL simulatedError(void*) { return ""; }

// A synthetic pose: wrist position, roll about the view axis, per-finger curl (index..pinky), thumb curl, the thumb tip
// closing onto the index tip, and a push toward the panel (negative z).
struct SynthPose {
  float wx = 0, wy = -0.06f, wz = 0.15f, roll = 0;
  float curl[4] = {0, 0, 0, 0};
  float thumb = 0, pinch = 0, push = 0;
};

static float smooth01(float x) { x = (std::max)(0.0f, (std::min)(1.0f, x)); return x * x * (3 - 2 * x); }

// Built-in clips, selected by the "animation" setting. "circle" is the original scripted motion (wrist circling,
// a pinch every 3 s); "still" holds an open hand. All loop, positioned 15 cm in front of the panel.
static SynthPose animatedPose(const std::string& animation, bool right, double t) {
  SynthPose p;
  const float side = right ? 1.0f : -1.0f;
  p.wx = side * 0.08f;
  const double tau = 6.283185307179586;
  if (animation == "circle") {
    p.wx += 0.04f * (float)std::cos(t * 1.3); p.wy += 0.04f * (float)std::sin(t * 1.3);
    const double phase = std::fmod(t, 3.0);
    p.pinch = phase < 0.6 ? (float)std::sin(phase / 0.6 * 3.14159265) : 0.0f;
  } else if (animation == "wave") {
    p.roll = 0.35f * (float)std::sin(tau * 1.2 * t);
    p.wy += 0.03f;
  } else if (animation == "pinch") {
    const double phase = std::fmod(t, 2.0);
    p.pinch = phase < 1.0 ? (float)std::sin(phase * 3.14159265) : 0.0f;
    p.curl[1] = p.curl[2] = p.curl[3] = 0.25f * p.pinch;
  } else if (animation == "grab") {
    const float c = 0.5f - 0.5f * (float)std::cos(tau * t / 2.4);
    for (float& f : p.curl) f = c;
    p.thumb = c * 0.8f;
  } else if (animation == "point") {
    p.curl[1] = p.curl[2] = p.curl[3] = 0.92f; p.thumb = 0.7f;
    const float tap = (float)std::sin(tau * t / 1.2);
    p.push = 0.025f * (tap > 0 ? tap * tap : 0.0f);
  } else if (animation == "count") {
    // 0..5 fingers extended in turn: index, middle, ring, pinky, then thumb; one step per second.
    const double cycle = std::fmod(t, 6.0);
    for (int f = 0; f < 4; f++) p.curl[f] = 1.0f - smooth01((float)(cycle - f) * 4.0f);
    p.thumb = 1.0f - smooth01((float)(cycle - 4) * 4.0f);
    for (float& f : p.curl) f *= 0.95f;
    p.thumb *= 0.8f;
  }
  return p;
}

// Keypoints for a pose: palm toward the panel, fingers up; curling bends each finger toward the panel.
XrbHand posedHand(int id, bool right, const SynthPose& pose) {
  XrbHand h{};
  h.id = id;
  h.handedness = right ? 1 : 0;
  const float side = right ? 1.0f : -1.0f;
  const float cr = std::cos(pose.roll), sr = std::sin(pose.roll);
  const float wz = pose.wz - pose.push;
  // Local (x up the palm sideways, y along the fingers) rotated by roll about the wrist, then placed.
  auto set = [&](int k, float lx, float ly, float z) {
    h.keypoints[k * 4] = pose.wx + lx * cr - ly * sr, h.keypoints[k * 4 + 1] = pose.wy + lx * sr + ly * cr;
    h.keypoints[k * 4 + 2] = z, h.keypoints[k * 4 + 3] = 0.9f;
  };
  set(0, 0, 0, wz);
  const float seg[3] = {0.035f, 0.025f, 0.02f}, bend[3] = {1.2f, 1.7f, 1.2f};
  float tips[4][3] = {};
  for (int f = 0; f < 4; f++) {
    float x = side * (0.03f - 0.02f * f), y = 0.075f - 0.005f * f, z = wz, angle = 0;
    set(5 + f * 4, x, y, z);
    for (int s = 0; s < 3; s++) {
      angle += pose.curl[f] * bend[s];
      y += seg[s] * std::cos(angle); z -= seg[s] * std::sin(angle);
      set(6 + f * 4 + s, x, y, z);
    }
    tips[f][0] = x, tips[f][1] = y, tips[f][2] = z;
  }
  // Thumb: from beside the wrist toward the index; curl folds it over the palm, pinch closes it onto the index tip.
  const float tx0 = side * 0.045f, ty0 = 0.02f;
  for (int s = 0; s < 3; s++) set(1 + s, tx0 + side * 0.01f * s * (1 - pose.thumb), ty0 + 0.02f * (s + 1) * (1 - 0.4f * pose.thumb), wz + 0.01f - 0.015f * pose.thumb * s);
  float tipX = tx0 + side * 0.03f, tipY = ty0 + 0.08f, tipZ = wz + 0.01f;
  const float palmX = side * 0.0f, palmY = 0.045f, palmZ = wz - 0.03f;
  tipX += (palmX - tipX) * pose.thumb; tipY += (palmY - tipY) * pose.thumb; tipZ += (palmZ - tipZ) * pose.thumb;
  tipX += (tips[0][0] - tipX) * pose.pinch; tipY += (tips[0][1] - tipY) * pose.pinch; tipZ += (tips[0][2] - tipZ) * pose.pinch;
  set(4, tipX, tipY, tipZ);
  return h;
}

// One hand at time t (s): the original scripted motion, kept for tests and `--input=simulated`.
XrbHand simulatedHand(int id, bool right, double t) { return posedHand(id, right, animatedPose("circle", right, t)); }

int32_t XRB_CALL simulatedStart(void* self) {
  auto* s = (Simulated*)self;
  const int count = jsonOr(s->cfg, "hands", 1) >= 2 ? 2 : 1;
  const double rate = (std::max)(1.0, (std::min)(240.0, jsonOr(s->cfg, "rateHz", 60.0)));
  // "animation" picks a built-in clip (circle, still, wave, pinch, grab, point, count); "motion": false means still.
  std::string animation = jsonOr(s->cfg, "animation", jsonOr(s->cfg, "motion", true) ? "circle" : "still");
  static const char* const kClips[] = {"circle", "still", "wave", "pinch", "grab", "point", "count"};
  if (std::find(std::begin(kClips), std::end(kClips), animation) == std::end(kClips)) animation = "still";
  s->running = true;
  s->thread = std::thread([s, count, rate, animation] {
    const std::string text = "simulated: " + std::to_string(count) + " hand(s) at " + std::to_string((int)rate) + " Hz, " + animation;
    s->host->set_input_status(s->host->ctx, XRB_INPUT_RUNNING, (float)rate, text.c_str());
    const double t0 = channel::hostTimeMs();
    for (long long i = 0;; i++) {
      const double due = t0 + i * 1000.0 / rate;
      if (!waitUntil(due, s->running)) return;
      const double t = (due - t0) / 1000.0;
      XrbHand hands[2] = {posedHand(1, true, animatedPose(animation, true, t)), posedHand(2, false, animatedPose(animation, false, t + 1.5))};
      XrbHandFrame f{};
      f.size = sizeof(f);
      f.capabilities = 0;  // keypoints only: gestures are derived from them
      f.capture_time_ms = due;
      f.tracking_hz = (float)rate;
      f.count = (uint32_t)count;
      f.hands = hands;
      s->host->publish_hands(s->host->ctx, &f);
    }
  });
  return 0;
}

void XRB_CALL simulatedStop(void* self) {
  auto* s = (Simulated*)self;
  s->running = false;
  if (s->thread.joinable()) s->thread.join();
}
void XRB_CALL simulatedDestroy(void* self) {
  simulatedStop(self);
  delete (Simulated*)self;
}
const XrbInputApi kSimulated = {sizeof(XrbInputApi), simulatedError, simulatedStart, simulatedStop, simulatedDestroy};
void* XRB_CALL createSimulated(const XrbHost* host, const char* config, const XrbInputApi** api) {
  *api = &kSimulated;
  return new Simulated{host, jsonObject(config)};
}

}  // namespace

std::vector<BuiltinEntry> builtinInputs() {
  return {
      {XRB_ROLE_INPUT, "none", "no hands", (void*)&createNone},
      {XRB_ROLE_INPUT, "replay", "plays a .hands recording at its recorded timing", (void*)&createReplay},
      {XRB_ROLE_INPUT, "simulated", "scripted hands, no device", (void*)&createSimulated},
  };
}

}  // namespace providers
