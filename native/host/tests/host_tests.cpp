// Unit tests for the host's pure functions. Run: build\Release\host-tests.exe
#include <algorithm>
#include <array>
#include <chrono>
#include <atomic>
#include <memory>
#include <cmath>
#include <functional>
#include <cstdlib>
#include <mutex>
#include <cstring>
#include <cstdio>
#include <cwchar>
#include <cwctype>
#include <map>
#include <set>
#include <string>
#include <thread>
#include <filesystem>
#include <vector>

#include "app_icon.h"
#include "debug_topics.h"
#include "display_delay.h"
#include "frame_governor.h"
#include "frame_pacer.h"
#include "frame_governor_tests.h"
#include "page_frame_turn.h"
#include "json_util.h"
#include "app_scheme.h"
#include "args.h"
#include "builtin_placement.h"
#include "host_channel.h"
#include "hand_profile.h"
#include "hand_recording.h"
#include "host_config.h"
#include "log.h"
#include "machine_counters_win.h"
#include "machine_topics.h"
#include "plugins.h"
#include "providers.h"
#include "status_report.h"
#include "video_recorder.h"
#include <windows.h>
#include <objbase.h>
#include <d3d11.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <wrl/client.h>
// rpcndr.h (via objbase.h) defines `small` as `char`, which breaks the older tests that use it as a name.
#undef small
#include <cstdlib>
#include "xrb_plugin.h"

#include <cstddef>
#include <vector>

extern "C" size_t xrb_abi_check_c(int which);  // native/plugin-sdk/tests/abi_check.c, compiled as C

static int g_failures = 0;
#define EXPECT(cond)                                                     \
  do {                                                                   \
    if (!(cond)) {                                                       \
      std::printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond);        \
      g_failures++;                                                      \
    }                                                                    \
  } while (0)

static bool approx(float a, float b, float eps = 1e-4f) { return std::fabs(a - b) < eps; }

static void testArgs() {
  wchar_t exe[] = L"app-host.exe";
  wchar_t perspective[] = L"--camera-projection=perspective";
  wchar_t orthographic[] = L"--camera-projection=orthographic";
  wchar_t invalid[] = L"--camera-projection=parallel";
  wchar_t* perspectiveArgs[] = {exe, perspective};
  wchar_t* orthographicArgs[] = {exe, orthographic};
  wchar_t* invalidArgs[] = {exe, invalid};
  EXPECT(parseArgs(2, perspectiveArgs).cameraProjection == "perspective");
  EXPECT(parseArgs(2, orthographicArgs).cameraProjection == "orthographic");
  EXPECT(parseArgs(2, invalidArgs).cameraProjection == "perspective");
  wchar_t background[] = L"--background=on", foreground[] = L"--background=off";
  wchar_t* backgroundArgs[] = {exe, background};
  wchar_t* foregroundArgs[] = {exe, foreground};
  EXPECT(!parseArgs(1, backgroundArgs).background);
  EXPECT(parseArgs(2, backgroundArgs).background);
  EXPECT(!parseArgs(2, foregroundArgs).background);
  HostArgs diagnostic = parseArgs(2, backgroundArgs);
  diagnostic.input = "tracker"; diagnostic.display = "stereo-panel"; diagnostic.platform = "station";
  const auto selected = hostcfg::selectRoles(nlohmann::json{{"inputs", {"tracker", "mouse", "keyboard"}}, {"display", "stereo-panel"}, {"platform", "station"}}, diagnostic);
  EXPECT(selected.input == "none" && selected.inputs.empty() && selected.display == "desktop" && selected.platform.empty());
  EXPECT(!selected.mouse && !selected.keyboard);
  wchar_t governorOff[] = L"--frame-governor=off", governorOn[] = L"--frame-governor=on";
  wchar_t* governorOffArgs[] = {exe, governorOff};
  wchar_t* governorOnArgs[] = {exe, governorOn};
  EXPECT(parseArgs(1, governorOffArgs).frameGovernor && !parseArgs(1, governorOffArgs).frameGovernorGiven);
  EXPECT(!parseArgs(2, governorOffArgs).frameGovernor && parseArgs(2, governorOffArgs).frameGovernorGiven);
  EXPECT(parseArgs(2, governorOnArgs).frameGovernor && parseArgs(2, governorOnArgs).frameGovernorGiven);
  // The next-refresh present is on unless a run asks for the blocking Present with --present-next-refresh=off.
  wchar_t presentOff[] = L"--present-next-refresh=off", presentOn[] = L"--present-next-refresh=on", presentZero[] = L"--present-next-refresh=0";
  wchar_t* presentOffArgs[] = {exe, presentOff};
  wchar_t* presentOnArgs[] = {exe, presentOn};
  wchar_t* presentZeroArgs[] = {exe, presentZero};
  EXPECT(parseArgs(1, presentOffArgs).presentNextRefresh);
  EXPECT(!parseArgs(2, presentOffArgs).presentNextRefresh);
  EXPECT(!parseArgs(2, presentZeroArgs).presentNextRefresh);
  EXPECT(parseArgs(2, presentOnArgs).presentNextRefresh);
}

static void testFrameGovernorSwitch() {
  HostArgs args;
  nlohmann::json none = nlohmann::json::object();
  EXPECT(hostcfg::frameGovernorEnabled(none, args));
  EXPECT(!hostcfg::frameGovernorEnabled(nlohmann::json{{"frameGovernor", false}}, args));
  EXPECT(hostcfg::frameGovernorEnabled(nlohmann::json{{"frameGovernor", true}}, args));
  EXPECT(!hostcfg::frameGovernorEnabled(nlohmann::json{{"plugins", {{"desktop", {{"frameGovernor", false}}}}}}, args));
  EXPECT(hostcfg::frameGovernorEnabled(nlohmann::json{{"plugins", {{"desktop", {{"fullscreen", true}}}}}}, args));
  EXPECT(hostcfg::frameGovernorEnabled(nlohmann::json{{"frameGovernor", "off"}}, args));
  // The command line wins over the saved setting in both directions.
  HostArgs off = args, on = args;
  off.frameGovernor = false, off.frameGovernorGiven = true;
  on.frameGovernor = true, on.frameGovernorGiven = true;
  EXPECT(hostcfg::frameGovernorEnabled(nlohmann::json{{"frameGovernor", true}}, off) == false);
  EXPECT(hostcfg::frameGovernorEnabled(nlohmann::json{{"frameGovernor", false}}, on) == true);

  // The Run settings' floor, target and step reach the governor from the desktop block, a package's from the top level.
  using framegov::Tuning;
  EXPECT(hostcfg::frameGovernorTuning(none) == (Tuning{30, 45, 15}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json{{"frameGovernorMinFps", 45}, {"frameGovernorTargetHz", 35}}) == (Tuning{45, 35}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json::parse(
      R"({"frameGovernorStepFps":10,"plugins":{"desktop":{"frameGovernorStepFps":5}}})")) == (Tuning{30, 45, 5}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json{{"frameGovernorStepFps", 1e30}}) == (Tuning{30, 45, 15}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json::parse(
      R"({"frameGovernorMinFps":25,"plugins":{"desktop":{"frameGovernorMinFps":50,"frameGovernorTargetHz":55}}})")) == (Tuning{50, 55}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json{{"frameGovernorMinFps", "45"}, {"frameGovernorTargetHz", 44.6}}) == (Tuning{30, 45}));
  EXPECT(hostcfg::frameGovernorTuning(nlohmann::json{{"frameGovernorMinFps", 1e30}, {"frameGovernorTargetHz", -5}}) == (Tuning{60, 20}));
}

static void testFaviconPixels() {
  const unsigned char bgra[] = {
      0x00, 0x00, 0xff, 0xff, 0x00, 0xff, 0x00, 0xff,
      0xff, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff, 0xff,
  };
  HICON icon = loadIconPixels(bgra, 2, 2, 16);
  EXPECT(icon != nullptr);
  if (icon) DestroyIcon(icon);
}

static void testResolveAppPath() {
  const std::wstring root = L"C:\\app";
  std::wstring f;
  EXPECT(resolveAppPath(root, "/", &f) && f == L"C:\\app\\index.html");
  EXPECT(resolveAppPath(root, "/assets/main.js?v=3#x", &f) && f == L"C:\\app\\assets\\main.js");
  EXPECT(resolveAppPath(root, "/a/./b//c.png", &f) && f == L"C:\\app\\a\\b\\c.png");
  EXPECT(resolveAppPath(root, "/models/my%20model.glb", &f) && f == L"C:\\app\\models\\my model.glb");
  EXPECT(resolveAppPath(root, "/sub/", &f) && f == L"C:\\app\\sub\\index.html");
  // Anything that could leave the app folder is refused.
  EXPECT(!resolveAppPath(root, "/../secret.txt", &f));
  EXPECT(!resolveAppPath(root, "/a/../../secret.txt", &f));
  EXPECT(!resolveAppPath(root, "/%2e%2e/secret.txt", &f));
  EXPECT(!resolveAppPath(root, "/C:/Windows/win.ini", &f));
  // An encoded backslash is either refused or stays a literal name inside the root.
  EXPECT(!resolveAppPath(root, "/a%5c..%5c..%5csecret", &f) ||
         (f.rfind(L"C:\\app\\", 0) == 0 && f.find(L"\\..") == std::wstring::npos));
}

static void testWebSocket() {
  // RFC 6455 section 1.3 example.
  EXPECT(channel::acceptKey("dGhlIHNhbXBsZSBub25jZQ==") == "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
  uint8_t small[3] = {1, 2, 3};
  auto f = channel::encodeBinaryFrame(small, 3);
  EXPECT(f.size() == 5 && f[0] == 0x82 && f[1] == 3 && f[4] == 3);
  std::vector<uint8_t> mid(300, 7);
  f = channel::encodeBinaryFrame(mid.data(), mid.size());
  EXPECT(f.size() == 304 && f[1] == 126 && f[2] == 1 && f[3] == 44);
  std::vector<uint8_t> big(70000, 9);
  f = channel::encodeBinaryFrame(big.data(), big.size());
  EXPECT(f.size() == 70010 && f[1] == 127 && f[7] == 1 && f[8] == 0x11 && f[9] == 0x70);
}

// Channel v2 payloads as protocol.ts decodes them (packages/sdk/test/channel.test.ts mirrors these bytes).
// The page's display lead starts from this: the delay from a page frame's copy to the vblank that first showed it.
static void testDisplayDelay() {
  using displaydelay::Meter;
  EXPECT(channel::kDisplay == 26 && sizeof(displaydelay::Payload) == 40);
  EXPECT(offsetof(displaydelay::Payload, samples) == 4 && offsetof(displaydelay::Payload, copies) == 7 && offsetof(displaydelay::Payload, copyMs) == 8);
  Meter m;
  auto p = m.payload(true);
  EXPECT(p.samples == 0 && p.copies == 0 && p.flags == displaydelay::kHostFrames);
  EXPECT(m.payload(false).flags == 0);
  // Copied at 100, first presented as Present 5, shown at the vblank at 130.
  m.copied(100);
  m.presented(5);
  m.synced(5, 130);
  p = m.payload(false);
  EXPECT(p.samples == 1 && approx(p.copyToVblankMs, 30));
  // A Present with no new copy repeats the old frame; its vblank is not a delay. Neither is a Present never seen (a black one).
  m.presented(6);
  m.synced(6, 147);
  m.synced(7, 164);
  EXPECT(m.payload(false).samples == 1);
  // The same statistics read twice count once.
  m.copied(200);
  m.presented(8);
  m.synced(8, 240);
  m.synced(8, 240);
  p = m.payload(false);
  EXPECT(p.samples == 2 && approx(p.copyToVblankMs, 35));
  // A Present count that went back is ignored; a delay below zero or over 500 ms is a clock mismatch.
  m.copied(300);
  m.presented(4);
  m.presented(9);
  m.synced(9, 290);
  m.copied(400);
  m.presented(10);
  m.synced(10, 1000);
  EXPECT(m.payload(false).samples == 2);
  // Statistics that stopped following the Present counts forget the unmatched Presents, and counting starts again.
  m.copied(500);
  m.presented(11);
  m.disjoint();
  m.synced(11, 520);
  EXPECT(m.payload(false).samples == 2);
  m.copied(600);
  m.presented(2);
  m.synced(2, 650);
  p = m.payload(false);
  EXPECT(p.samples == 3 && approx(p.copyToVblankMs, 40));
  // The newest copies come first, four of them.
  EXPECT(p.copies == 4 && p.copyMs[0] == 600 && p.copyMs[1] == 500 && p.copyMs[2] == 400 && p.copyMs[3] == 300);
  // The median covers the newest 64 delays.
  Meter w;
  for (uint32_t i = 1; i <= 100; i++) {
    w.copied(i * 20.0);
    w.presented(i);
    w.synced(i, i * 20.0 + (i <= 36 ? 80 : 25));
  }
  p = w.payload(false);
  EXPECT(p.samples == displaydelay::kWindow && approx(p.copyToVblankMs, 25));
  std::printf("display delay: copy-to-vblank median %.1f ms over %u frames\n", double(p.copyToVblankMs), unsigned(p.samples));
}

static void testChannelV2() {
  EXPECT(channel::kVersion == 2);
  EXPECT(channel::kProjection == 6 && channel::kSetProjection == 103);
  // A 3D display: 3840-pixel eyes, a 3840-pixel window, each eye shown at 1920. A window as wide as one eye, or wider,
  // squeezes nothing; a mono view that shows the left half of the window is squeezed like one eye of a pair.
  EXPECT(channel::shownEyeWidth(3840, 3840, true, false) == 1920);
  EXPECT(channel::shownEyeWidth(3840, 1920, true, false) == 1920 && channel::shownEyeWidth(7680, 1920, true, false) == 1920);
  EXPECT(channel::shownEyeWidth(1920, 1920, false, false) == 1920 && channel::shownEyeWidth(1920, 1920, false, true) == 960);
  EXPECT(channel::shownEyeWidth(0, 1920, true, false) == 1920);
  XrbHand hand{};
  hand.id = 7;
  XrbHandFrame f{};
  f.size = sizeof(f);
  f.capabilities = XRB_CAP_PINCH | XRB_CAP_PALM;
  f.capture_time_ms = 1234.5;
  f.tracking_hz = 60;
  f.count = 1;
  f.hands = &hand;
  std::vector<uint8_t> h = channel::encodeHands(f);
  EXPECT(h.size() == 16 + 456 && h[12] == 1 && h[13] == (XRB_CAP_PINCH | XRB_CAP_PALM) && h[16] == 7);

  std::vector<uint8_t> st = channel::encodeStatus(XRB_INPUT_DEVICE_MISSING, 0, "no camera");
  EXPECT(st.size() == 19 && st[0] == 3 && st[8] == 9 && memcmp(&st[10], "no camera", 9) == 0);

  const uint8_t rgb[8] = {1, 2, 3, 4, 5, 6, 0xEE, 0xEE};  // one row of 2 RGB pixels, stride 8: the pad is dropped
  XrbBox box{10, 20, 30, 40, 0.9f};
  XrbImage img{};
  img.size = sizeof(img);
  img.stream = 3;
  img.label = "Camera 2 colour";
  img.format = XRB_IMAGE_RGB8;
  img.width = 2, img.height = 1, img.full_width = 4, img.full_height = 2;
  img.stride = 8;
  img.pixels = rgb;
  img.box_count = 1;
  img.boxes = &box;
  std::vector<uint8_t> p;
  channel::MessageType type{};
  EXPECT(channel::encodeImage(img, &p, &type));
  EXPECT(type == channel::kDebugImage + 3);
  EXPECT(p.size() == 12 + 15 + 20 + 6);
  EXPECT(p[0] == 3 && p[1] == XRB_IMAGE_RGB8 && p[2] == 1 && p[3] == 15);
  uint16_t dims[4];
  memcpy(dims, &p[4], 8);
  EXPECT(dims[0] == 2 && dims[1] == 1 && dims[2] == 4 && dims[3] == 2);
  EXPECT(memcmp(&p[12], "Camera 2 colour", 15) == 0);
  float bx[5];
  memcpy(bx, &p[27], 20);
  EXPECT(bx[0] == 10 && bx[3] == 40 && approx(bx[4], 0.9f));
  EXPECT(p[47] == 1 && p[52] == 6);
  img.stream = channel::kDebugStreams;  // no message type left
  EXPECT(!channel::encodeImage(img, &p, &type));
  img.stream = 0, img.format = 99;
  EXPECT(!channel::encodeImage(img, &p, &type));
}

// Page heartbeat in both forms (old: fps only), and the status line for tools.
static void testStatusReport() {
  auto frame = [](size_t payload) {
    std::vector<uint8_t> m(sizeof(channel::Header) + payload, 0);
    m[0] = channel::kPageFrame;
    m[1] = channel::kVersion;
    return m;
  };
  const size_t p = sizeof(channel::Header);
  std::vector<uint8_t> oldMsg = frame(12);
  float fps = 59.5f;
  memcpy(&oldMsg[p + 8], &fps, 4);
  PageReport r;
  EXPECT(decodePageFrame(oldMsg.data(), oldMsg.size(), &r));
  EXPECT(std::fabs(r.fps - 59.5) < 1e-6 && std::isnan(r.frameMs) && std::isnan(r.latencyMs) && r.eyeW == 0);

  std::vector<uint8_t> newMsg = frame(24);
  const float vals[] = {60.0f, 16.6f, 21.0f};
  memcpy(&newMsg[p + 8], vals, sizeof(vals));
  const uint16_t eye[] = {1920, 1080};
  memcpy(&newMsg[p + 20], eye, sizeof(eye));
  EXPECT(decodePageFrame(newMsg.data(), newMsg.size(), &r));
  EXPECT(std::fabs(r.frameMs - 16.6) < 1e-4 && std::fabs(r.latencyMs - 21.0) < 1e-6 && r.eyeW == 1920 && r.eyeH == 1080);

  std::vector<uint8_t> shortMsg = frame(8);
  EXPECT(!decodePageFrame(shortMsg.data(), shortMsg.size(), &r));
  newMsg[0] = channel::kEyes;
  EXPECT(!decodePageFrame(newMsg.data(), newMsg.size(), &r));

  // The page's 2D/3D request: one byte after the header.
  std::vector<uint8_t> setView = frame(1);
  setView[0] = channel::kSetView;
  bool want = true;
  EXPECT(decodeSetView(setView.data(), setView.size(), &want) && !want);
  setView[p] = 1;
  EXPECT(decodeSetView(setView.data(), setView.size(), &want) && want);
  EXPECT(!decodeSetView(setView.data(), p, &want));
  EXPECT(!decodeSetView(newMsg.data(), newMsg.size(), &want));
  setView[0] = channel::kSetCameras;
  EXPECT(decodeSetCameras(setView.data(), setView.size(), &want) && want);
  setView[p] = 0;
  EXPECT(decodeSetCameras(setView.data(), setView.size(), &want) && !want);
  EXPECT(!decodeSetCameras(setView.data(), p, &want));
  EXPECT(!decodeSetView(setView.data(), setView.size(), &want));
  setView[0] = channel::kSetProjection;
  setView[p] = 1;
  EXPECT(decodeSetProjection(setView.data(), setView.size(), &want) && want);
  setView[p] = 0;
  EXPECT(decodeSetProjection(setView.data(), setView.size(), &want) && !want);
  setView[p] = 2;
  EXPECT(!decodeSetProjection(setView.data(), setView.size(), &want));
  EXPECT(!decodeSetProjection(setView.data(), p, &want));
  // Legacy Pause stays byte-identical for ordinary runs; a run whose observer hook owns Pause never gets kPause=1.
  EXPECT(legacyPauseValue(true, false) == 1 && legacyPauseValue(false, false) == 0);
  EXPECT(legacyPauseValue(true, true) == -1 && legacyPauseValue(false, true) == -1);
  std::vector<uint8_t> applied = frame(2); applied[0] = channel::kSetAppliedPause; applied[p] = '{'; applied[p + 1] = '}';
  std::string json;
  EXPECT(decodeAppliedPause(applied.data(), applied.size(), channel::kSetAppliedPause, &json) && json == "{}");
  EXPECT(!decodeAppliedPause(applied.data(), applied.size(), channel::kAppliedPauseStatus, &json));
  EXPECT(!decodeAppliedPause(applied.data(), p, channel::kSetAppliedPause, &json));
  EXPECT(!decodeAppliedPause(setView.data(), setView.size(), channel::kSetProjection, &json));
  applied.resize(p + 4097); EXPECT(!decodeAppliedPause(applied.data(), applied.size(), channel::kSetAppliedPause, &json));

  HostStatus s;
  s.uptimeS = 3.25;
  s.handState = "off";
  s.clients = 1;
  EXPECT(statusJson(s) == "{\"uptimeS\":3.2,\"session\":false,\"stereo\":false,\"pageFps\":null,\"frameMs\":null,\"latencyMs\":null,\"eyeW\":null,\"eyeH\":null,"
                          "\"pageAgeMs\":null,\"handsHz\":0.0,\"handState\":\"off\",\"hands\":0,\"clients\":1}");
  s.pageSeen = true;
  s.page = r;  // the new-form report above
  s.page.latencyMs = std::nan("");
  s.pageAgeMs = 120;
  s.handsHz = 55.4;
  s.handState = "run\"ning";
  s.handCount = 2;
  s.session = true;
  s.stereo = true;
  EXPECT(statusJson(s) == "{\"uptimeS\":3.2,\"session\":true,\"stereo\":true,\"pageFps\":60.0,\"frameMs\":16.60,\"latencyMs\":null,\"eyeW\":1920,\"eyeH\":1080,"
                          "\"pageAgeMs\":120,\"handsHz\":55.4,\"handState\":\"run\\\"ning\",\"hands\":2,\"clients\":1}");
  // The panel's live switch and steppers confirm a change from these keys.
  s.frameGovernor = true, s.pageFpsCap = 45, s.frameGovernorMinFps = 30, s.frameGovernorTargetHz = 45, s.frameGovernorStepFps = 5;
  EXPECT(statusJson(s).ends_with(",\"clients\":1,\"frameGovernor\":true,\"pageFpsCap\":45,\"frameGovernorMinFps\":30,\"frameGovernorTargetHz\":45,\"frameGovernorStepFps\":5}"));
  // The panel sends a new Debug overlay shortcut only to a host that reports the one it listens for.
  s.debugShortcut = "Ctrl+KeyD";
  EXPECT(statusJson(s).ends_with(",\"frameGovernorStepFps\":5,\"debugShortcut\":\"Ctrl+KeyD\"}"));
}

// page_frame_done (ABI 1.4): the tracker's turn signal arrives once per frame, in order, and never later than the time limit.
static void testPageFrameTurn() {
  std::vector<XrbPageFrameDoneV1> got;
  pageturn::Frames frames([&](const XrbPageFrameDoneV1& e) { got.push_back(e); });
  std::map<uint32_t, pageturn::Probe> gpu;
  const auto probe = [&](uint32_t id) { return gpu.count(id) ? gpu[id] : pageturn::Probe::pending; };
  using pageturn::Probe;

  // Three frames queued 16 ms apart; the GPU has finished the first two.
  EXPECT(frames.submit(0) == 1 && frames.submit(16) == 2 && frames.submit(32) == 3);
  gpu[1] = gpu[2] = Probe::done;
  frames.poll(40, probe);
  EXPECT(got.size() == 2 && got[0].frame_id == 1 && got[1].frame_id == 2);
  EXPECT(got[0].status == XRB_PAGE_FRAME_DONE && got[0].submitted_ms == 0 && got[0].done_ms == 40);
  EXPECT(got[0].size == sizeof(XrbPageFrameDoneV1));
  EXPECT(got[0].after_hand_pass == 0 && got[1].after_hand_pass == 0);  // submitted without a hand pass
  frames.poll(41, probe);
  EXPECT(got.size() == 2 && frames.waiting() == 1);  // 3 is still unfinished and under the limit
  gpu[3] = Probe::done;
  frames.poll(50, probe);
  EXPECT(got.size() == 3 && got[2].frame_id == 3 && got[2].status == XRB_PAGE_FRAME_DONE);
  frames.poll(60, probe);
  EXPECT(got.size() == 3);  // each frame is reported once

  // A finished frame behind an unfinished one waits: ids reach the plugin in order.
  got.clear();
  gpu.clear();
  frames.submit(100);  // 4
  frames.submit(110);  // 5
  gpu[5] = Probe::done;
  frames.poll(120, probe);
  EXPECT(got.empty());
  gpu[4] = Probe::done;
  frames.poll(121, probe);
  EXPECT(got.size() == 2 && got[0].frame_id == 4 && got[1].frame_id == 5);

  // A stuck query: nothing before the limit, a TIMED_OUT report at it, and the frames behind it are not held.
  got.clear();
  gpu.clear();
  frames.submit(200);  // 6, never finishes
  frames.submit(210);  // 7
  gpu[7] = Probe::done;
  frames.poll(200 + pageturn::kTimeLimitMs - 1, probe);
  EXPECT(got.empty());
  frames.poll(200 + pageturn::kTimeLimitMs, probe);
  EXPECT(got.size() == 2 && got[0].frame_id == 6 && got[0].status == XRB_PAGE_FRAME_TIMED_OUT);
  EXPECT(got[0].done_ms == 200 + pageturn::kTimeLimitMs && got[1].frame_id == 7 && got[1].status == XRB_PAGE_FRAME_DONE);
  EXPECT(frames.waiting() == 0);

  // A failed query reports LOST at once, without waiting for the limit.
  got.clear();
  gpu.clear();
  frames.submit(400);  // 8
  gpu[8] = Probe::failed;
  frames.poll(401, probe);
  EXPECT(got.size() == 1 && got[0].frame_id == 8 && got[0].status == XRB_PAGE_FRAME_LOST);

  // More frames queued than the queue holds: the oldest is reported LOST, in order, before the newest is queued.
  got.clear();
  gpu.clear();
  for (size_t i = 0; i <= pageturn::kCapacity; ++i) frames.submit(500);
  EXPECT(got.size() == 1 && got[0].frame_id == 9 && got[0].status == XRB_PAGE_FRAME_LOST);
  EXPECT(frames.waiting() == pageturn::kCapacity);

  // after_hand_pass (ABI 1.5): carried per frame, in every status, and the struct grew only at its end.
  got.clear();
  gpu.clear();
  pageturn::Frames marked([&](const XrbPageFrameDoneV1& e) { got.push_back(e); });  // the queue above is full after the overflow case
  marked.submit(600, true);   // 1: started for a published hand pass
  marked.submit(610, false);  // 2: clock or Render-floor frame
  marked.submit(620, true);   // 3: a hand-pass frame that times out
  gpu[1] = Probe::done;
  gpu[2] = Probe::failed;
  marked.poll(621, probe);
  marked.poll(620 + pageturn::kTimeLimitMs, probe);
  EXPECT(got.size() == 3);
  EXPECT(got[0].after_hand_pass == 1 && got[1].after_hand_pass == 0 && got[2].after_hand_pass == 1);
  EXPECT(got[2].status == XRB_PAGE_FRAME_TIMED_OUT && got[0].reserved == 0);
  // An ABI 1.4 plugin was built with a 32-byte struct (4+4+4, 4 padding, 8+8): its fields keep their offsets, and a host's size
  // of 40 is the 1.5 size, so a plugin reads the new field only when the size it is given reaches it.
  EXPECT(offsetof(XrbPageFrameDoneV1, done_ms) + sizeof(double) == 32 && offsetof(XrbPageFrameDoneV1, after_hand_pass) == 32);
  EXPECT(sizeof(XrbPageFrameDoneV1) == 40 && got[0].size == 40);

  // A table written before ABI 1.4 ends before page_frame_done and gets no call; one that carries it does.
  providers::Input in;
  XrbInputApi api{};
  in.self = &api;
  in.api = &api;
  api.size = (uint32_t)offsetof(XrbInputApi, page_frame_done);
  EXPECT(!providers::hasPageFrameDone(in));
  api.size = sizeof(api);
  EXPECT(!providers::hasPageFrameDone(in));  // member left NULL
  api.page_frame_done = [](void*, const XrbPageFrameDoneV1*) {};
  EXPECT(providers::hasPageFrameDone(in));
  api.size = (uint32_t)offsetof(XrbInputApi, page_frame_done);
  EXPECT(!providers::hasPageFrameDone(in));
  in.self = nullptr;  // the handle owns nothing: no destroy call
  in.api = nullptr;
  EXPECT(XRB_ABI_MINOR == 5 && offsetof(XrbInputApi, page_frame_done) == offsetof(XrbInputApi, destroy) + sizeof(void*));
}

static std::wstring testExeDir() {
  wchar_t p[MAX_PATH];
  GetModuleFileNameW(nullptr, p, MAX_PATH);
  std::wstring s(p);
  return s.substr(0, s.find_last_of(L"\\/"));
}

// The real host, page and presenter with the test input opted in to page_frame_done: its
// log shows the ids the presenter produced, in order, and no call after the input stopped. Software frames (--gpu=0), as the
// portable-install smoke run uses: a CI runner has no GPU for the shared-texture path, so only the query after the software copy is observed.
static std::string runHostCapture(const std::wstring& commandLine, DWORD timeoutMs, bool* ok) {
  SECURITY_ATTRIBUTES sa{sizeof(sa), nullptr, TRUE};
  HANDLE readEnd = nullptr, writeEnd = nullptr;
  *ok = false;
  if (!CreatePipe(&readEnd, &writeEnd, &sa, 0)) return "";
  SetHandleInformation(readEnd, HANDLE_FLAG_INHERIT, 0);
  STARTUPINFOW si{};
  si.cb = sizeof(si);
  si.dwFlags = STARTF_USESTDHANDLES;
  si.hStdOutput = si.hStdError = writeEnd;
  si.hStdInput = GetStdHandle(STD_INPUT_HANDLE);
  PROCESS_INFORMATION pi{};
  std::wstring cmd = commandLine;
  const BOOL started = CreateProcessW(nullptr, cmd.data(), nullptr, nullptr, TRUE, CREATE_NO_WINDOW, nullptr, testExeDir().c_str(), &si, &pi);
  CloseHandle(writeEnd);
  if (!started) { CloseHandle(readEnd); return ""; }
  std::string out;
  std::thread reader([&] {
    char buf[4096];
    DWORD n = 0;
    while (ReadFile(readEnd, buf, sizeof(buf), &n, nullptr) && n) out.append(buf, n);
  });
  *ok = WaitForSingleObject(pi.hProcess, timeoutMs) == WAIT_OBJECT_0;
  if (!*ok) TerminateProcess(pi.hProcess, 1);
  reader.join();
  CloseHandle(readEnd);
  CloseHandle(pi.hProcess);
  CloseHandle(pi.hThread);
  return out;
}

static void testRealHostPageFrames() {
  const std::wstring dir = testExeDir();
  if (GetFileAttributesW((dir + L"\\app-host.exe").c_str()) == INVALID_FILE_ATTRIBUTES) {
    if (GetEnvironmentVariableW(L"APP_REQUIRE_HAND_TIMELINE_FIXTURE", nullptr, 0)) {
      std::fputs("Real-host page-frame check needs app-host.exe beside host-tests\n", stderr);
      EXPECT(false);
    } else std::puts("Real-host page-frame check skipped: no app-host.exe beside host-tests");
    return;
  }
  // The child host keeps its log and browser cache in a folder under the run's managed test root, never in the user's profile, and
  // two hosts cannot run at once (one instance mutex), so a held mutex or a missing root skips the check unless CI requires it.
  const bool required = GetEnvironmentVariableW(L"APP_REQUIRE_HAND_TIMELINE_FIXTURE", nullptr, 0) != 0;
  wchar_t testRoot[1024]{};
  const DWORD rootLen = GetEnvironmentVariableW(L"APP_TEST_ROOT", testRoot, _countof(testRoot));
  HANDLE other = OpenMutexW(SYNCHRONIZE, FALSE, L"Local\\XRHostRuntime");
  if (other) CloseHandle(other);
  if (!rootLen || rootLen >= _countof(testRoot) || other) {
    const char* why = other ? "another host is running (instance mutex held)" : "APP_TEST_ROOT is not set";
    if (required) { std::fprintf(stderr, "Real-host page-frame check cannot run: %s\n", why); EXPECT(false); }
    else std::printf("Real-host page-frame check skipped: %s\n", why);
    return;
  }
  const std::wstring dataDir = std::wstring(testRoot) + L"\\page-frames-" + std::to_wstring(GetCurrentProcessId());
  std::filesystem::create_directories(dataDir);
  SetEnvironmentVariableW(L"APP_HOST_DATA_DIR", dataDir.c_str());
  bool exited = false;
  const std::string log = runHostCapture(L"\"" + dir + L"\\app-host.exe\" --gpu=0 --window=640x480 --exit-after=5 --input=tinput --plugin-dir=\"" + dir +
                                         L"\\test-plugins\" --plugin.tinput.pageFrames=true", 60000, &exited);
  SetEnvironmentVariableW(L"APP_HOST_DATA_DIR", nullptr);
  std::error_code removed;
  std::filesystem::remove_all(dataDir, removed);
  EXPECT(exited);
  EXPECT(log.find("first page frame") != std::string::npos && log.find("shutting down") != std::string::npos);
  unsigned expectedId = 1, done = 0;
  std::vector<double> delays;
  for (size_t at = log.find("[tinput] page frame "); at != std::string::npos; at = log.find("[tinput] page frame ", at + 1)) {
    unsigned id = 0, status = 99;
    double delay = -1;
    unsigned afterPass = 99;
    if (sscanf_s(log.c_str() + at, "[tinput] page frame %u status %u delay %lf ms after hand pass %u", &id, &status, &delay, &afterPass) != 4) { EXPECT(false); break; }
    EXPECT(id == expectedId++);
    EXPECT(afterPass == 0);  // the pacer starts these frames on its clock (the test input sends no hand timing), so none is for a hand pass
    EXPECT(delay >= 0);
    done += status == XRB_PAGE_FRAME_DONE;
    if (status == XRB_PAGE_FRAME_DONE) delays.push_back(delay);
  }
  EXPECT(expectedId > 3 && done > 0);  // several frames of a painting page, the finished ones DONE
  EXPECT(log.find("[tinput error]") == std::string::npos);  // no out-of-order id and no call after stop()
  std::sort(delays.begin(), delays.end());
  std::printf("real host page frames: %u reported, %u done, done_ms minus submitted_ms median %.2f ms, largest %.2f ms\n", expectedId - 1, done,
              delays.empty() ? 0.0 : delays[delays.size() / 2], delays.empty() ? 0.0 : delays.back());
}

// The plugin ABI header means the same layouts to a C plugin and to the C++ host.
static void testPluginAbi() {
  const size_t cpp[] = {sizeof(XrbHand),     sizeof(XrbHandFrame), sizeof(XrbImage),     sizeof(XrbDisplayInfo), sizeof(XrbEyes),
                        sizeof(XrbHost),     sizeof(XrbInputApi),  sizeof(XrbDisplayApi), sizeof(XrbPlatformApi), sizeof(XrbPluginInfo)};
  for (int i = 0; i < (int)(sizeof(cpp) / sizeof(cpp[0])); i++) EXPECT(xrb_abi_check_c(i) == cpp[i]);
  EXPECT(XRB_INPUT_DEVICE_MISSING == 3 && XRB_INPUT_FAILED == 4);  // the channel's STATUS state numbers
  // ABI 1.2 display capability: read only when the plugin's struct covers it.
  XrbDisplayInfo d{};
  d.size = sizeof(d);
  EXPECT(!providers::pointerSpansPanel(d));
  d.pointer_spans_panel = 1;
  EXPECT(providers::pointerSpansPanel(d));
  d.size = (uint32_t)offsetof(XrbDisplayInfo, pointer_spans_panel);  // a 1.1 plugin's struct
  EXPECT(!providers::pointerSpansPanel(d));
}

// Discovery against the test plugins (C, /MD) built next to host-tests.
static void testPluginCatalog() {
  plugins::Catalog c;
  c.scan({testExeDir() + L"\\test-plugins", L"C:\\does\\not\\exist"});
  const plugins::Plugin* in = c.find(XRB_ROLE_INPUT, "tinput");
  EXPECT(in != nullptr);
  EXPECT(in && std::string(in->info.version) == "0.0.1" && in->dir.find(L"test-plugins\\input") != std::wstring::npos);
  EXPECT(c.find(XRB_ROLE_DISPLAY, "tdisplay") != nullptr);
  EXPECT(c.find(XRB_ROLE_PLATFORM, "tplatform") != nullptr);
  EXPECT(c.find(XRB_ROLE_DISPLAY, "tinput") == nullptr);  // name and role must both match
  // Wrong ABI major: queried, then rejected with both versions.
  EXPECT(c.find(XRB_ROLE_INPUT, "oldabi") == nullptr);
  bool oldRejected = false;
  for (const plugins::Rejected& r : c.rejected())
    if (r.path.find(L"oldabi") != std::wstring::npos && r.reason.find("plugin ABI 99.") != std::string::npos) oldRejected = true;
  EXPECT(oldRejected);
  // Unknown name: the available ones can be listed.
  EXPECT(c.find(XRB_ROLE_INPUT, "missing") == nullptr);
  EXPECT(c.names(XRB_ROLE_INPUT).find("tinput") != std::string::npos);
  EXPECT(c.find(XRB_ROLE_INPUT, "legacy") != nullptr);
  plugins::Catalog empty;
  EXPECT(empty.names(XRB_ROLE_INPUT) == "none found");
  const std::string json = plugins::catalogJson(c, {{XRB_ROLE_INPUT, "none", "no hands"}});
  EXPECT(json.rfind("{\"abi\":\"" + std::to_string(XRB_ABI_MAJOR) + "." + std::to_string(XRB_ABI_MINOR) + "\",\"plugins\":[{\"role\":\"input\",\"name\":\"none\"", 0) == 0);
  EXPECT(json.find("\"name\":\"tdisplay\"") != std::string::npos && json.find("\"builtin\":false") != std::string::npos);
  EXPECT(json.find("\"rejected\":[{\"path\":") != std::string::npos);
  std::string err;
  EXPECT(in && c.load(*in, &err) != nullptr);
}

// Roles and plugin configuration: command line over config file over defaults.
static void testHostConfig() {
  using nlohmann::json;
  EXPECT(hostcfg::inferValue("8000") == json(8000));
  EXPECT(hostcfg::inferValue("0.5") == json(0.5));
  EXPECT(hostcfg::inferValue("true") == json(true));
  EXPECT(hostcfg::inferValue("[1,2]") == json::array({1, 2}));
  EXPECT(hostcfg::inferValue("\"8000\"") == json("8000"));
  EXPECT(hostcfg::inferValue("C:\\cams") == json("C:\\cams"));
  EXPECT(hostcfg::inferValue("") == json(""));

  HostArgs urlArgs;
  const json online = {{"url", "https://example.test/apps/sample/"}};
  EXPECT(hostcfg::selectUrl(online, urlArgs) == "https://example.test/apps/sample/");
  EXPECT(hostcfg::selectUrl(json::object(), urlArgs).empty());
  EXPECT(hostcfg::selectUrl(json{{"url", 12}}, urlArgs).empty());
  urlArgs.appDir = L"local-app";
  EXPECT(hostcfg::selectUrl(online, urlArgs).empty());
  urlArgs.url = "https://override.test/";
  EXPECT(hostcfg::selectUrl(online, urlArgs) == urlArgs.url);

  HostArgs a;
  json file = json::parse(R"({"input":"tracker","display":"stereo","plugins":{"tracker":{"exposureUs":5000,"laserPower":100},"stereo":{"mode":"3d"}}})");
  hostcfg::Selection s = hostcfg::selectRoles(file, a);
  EXPECT(s.input == "tracker" && s.inputs == std::vector<std::string>{"tracker"} && s.mouse && s.keyboard);
  EXPECT(s.display == "stereo" && s.platform.empty());
  const json multi = json::parse(R"({"inputs":["mouse","tracker","simulated","tracker"],"input":"tracker"})");
  s = hostcfg::selectRoles(multi, a);
  EXPECT(s.mouse && !s.keyboard && s.inputs == (std::vector<std::string>{"tracker", "simulated"}));
  a.input = "replay";
  a.platform = "none";
  s = hostcfg::selectRoles(file, a);
  EXPECT(s.input == "replay" && s.inputs == std::vector<std::string>{"replay"} && s.platform.empty());
  s = hostcfg::selectRoles(json::object(), HostArgs{});
  EXPECT(s.input == "none" && s.display == "desktop" && s.platform.empty());  // the defaults
  EXPECT(s.view == "3d" && s.cameraProjection == "perspective");
  // A package records how its Run preset starts the app; an explicit command line still wins.
  const json started = json::parse(R"({"display":"stereo","displayFallback":"desktop","view":"2d","cameraProjection":"orthographic"})");
  s = hostcfg::selectRoles(started, HostArgs{});
  EXPECT(s.view == "2d" && s.cameraProjection == "orthographic" && s.displayFallback == "desktop");
  HostArgs explicitView;
  explicitView.view = "3d"; explicitView.viewGiven = true;
  explicitView.cameraProjection = "perspective"; explicitView.projectionGiven = true;
  s = hostcfg::selectRoles(started, explicitView);
  EXPECT(s.view == "3d" && s.cameraProjection == "perspective");
  s = hostcfg::selectRoles(json::parse(R"({"view":"sideways","cameraProjection":"fisheye"})"), HostArgs{});
  EXPECT(s.view == "3d" && s.cameraProjection == "perspective");
  // A package records the app's cursor style for the page; anything but a style name is ignored.
  EXPECT(hostcfg::selectRoles(json::parse(R"({"cursor":"ring-dot"})"), HostArgs{}).cursor == "ring-dot");
  // Auto and the scene arrow (ABI 1.2) pass through: the page resolves auto, and the host accepts arrow.
  for (const char* style : {"auto", "arrow"}) EXPECT(hostcfg::selectRoles(json{{"cursor", style}}, HostArgs{}).cursor == style);
  EXPECT(hostcfg::selectRoles(json::object(), HostArgs{}).cursor.empty());
  EXPECT(hostcfg::selectRoles(json::parse(R"({"cursor":"Ring<script>"})"), HostArgs{}).cursor.empty());
  // The cursor scale passes through from 1 to 5; missing, out of range or not a number is not set (0).
  EXPECT(hostcfg::selectRoles(json::parse(R"({"cursorScale":1.5})"), HostArgs{}).cursorScale == 1.5);
  for (const char* text : {R"({"cursorScale":1})", R"({"cursorScale":5})"}) EXPECT(hostcfg::selectRoles(json::parse(text), HostArgs{}).cursorScale > 0);
  for (const char* text : {R"({})", R"({"cursorScale":0.5})", R"({"cursorScale":5.5})", R"({"cursorScale":"2"})", R"({"cursorScale":null})"})
    EXPECT(hostcfg::selectRoles(json::parse(text), HostArgs{}).cursorScale == 0);
  // The app version passes through as given (a package's build version, a run's manifest version); anything that is
  // not 1 to 32 letters, digits, dots, dashes and pluses starting with a letter or digit is not set.
  for (const char* version : {"0.1.5", "2.0.0-beta.1", "1.0+build.7", "X"}) EXPECT(hostcfg::selectRoles(json{{"appVersion", version}}, HostArgs{}).appVersion == version);
  for (const char* text : {R"({})", R"({"appVersion":""})", R"({"appVersion":0.15})", R"({"appVersion":"1.0 <b>"})", R"({"appVersion":".1"})", R"({"appVersion":"123456789012345678901234567890123"})"})
    EXPECT(hostcfg::selectRoles(json::parse(text), HostArgs{}).appVersion.empty());

  a.pluginOptions = {{"tracker", "exposureUs", "8000"}, {"tracker", "area.size", "[0.4,0.3,0.3]"}, {"stereo", "mode", "2d"}};
  const json hp = hostcfg::pluginConfig(file, "tracker", a);
  EXPECT(hp["exposureUs"] == 8000 && hp["laserPower"] == 100);  // command line over file, rest kept
  EXPECT(hp["area"]["size"] == json::array({0.4, 0.3, 0.3}));
  EXPECT(hostcfg::pluginConfig(file, "stereo", a)["mode"] == "2d");
  EXPECT(hostcfg::pluginConfig(file, "missing", a) == json::object());
}

// Creating and starting providers, and what happens when one fails.
static void testProviderFailures() {
  plugins::Catalog c;
  c.scan({testExeDir() + L"\\test-plugins"});
  std::vector<std::string> logs;
  int lastState = -1;
  std::string lastStatus, lastLifecycle;
  int frames = 0, firstId = -1;
  providers::Sink sink;
  sink.log = [&](const std::string& src, int, const std::string& t) { logs.push_back(src + ": " + t); };
  sink.inputStatus = [&](int s, float, const std::string& t) { lastState = s, lastStatus = t; };
  sink.hands = [&](const XrbHandFrame& f) { frames++, firstId = f.count ? f.hands[0].id : -1; };
  sink.lifecycle = [&](int e, const std::string& j) { lastLifecycle = std::to_string(e) + j; };
  std::string err;
  // Unknown name: built-ins and plugins of that role are listed.
  providers::Input in;
  EXPECT(!providers::createInput("missing", c, "{}", &sink, &in, &err));
  EXPECT(err.find("no input provider named \"missing\"") != std::string::npos && err.find("none") != std::string::npos &&
         err.find("tinput") != std::string::npos);
  // A DLL compiled against the frozen earlier header loads, creates and runs unchanged.
  EXPECT(providers::createInput("legacy", c, "{}", &sink, &in, &err));
  EXPECT(providers::startInput(in, sink) && lastStatus == "legacy running");
  in.reset();
  // A plugin input that runs: one status, one frame with hand 7.
  EXPECT(providers::createInput("tinput", c, "{}", &sink, &in, &err) && !in.builtin);
  EXPECT(providers::startInput(in, sink) && lastState == XRB_INPUT_RUNNING && frames == 1 && firstId == 7);
  in.reset();
  // An input that fails to start: the app keeps going, the page is told why.
  EXPECT(providers::createInput("tinput", c, R"({"failStart":true})", &sink, &in, &err));
  EXPECT(!providers::startInput(in, sink));
  EXPECT(lastState == XRB_INPUT_FAILED && lastStatus.find("test failure on request") != std::string::npos);
  in.reset();
  EXPECT(!providers::createInput("tinput", c, R"({"failCreate":true})", &sink, &in, &err) && !in);
  // A display that fails: an error without fallback, the fallback with one.
  auto cfg = [](const std::string& n) { return n == "tdisplay" ? std::string(R"({"failStart":true})") : std::string("{}"); };
  providers::Display d;
  XrbDisplayInfo info{};
  EXPECT(!providers::openDisplay("tdisplay", "", c, cfg, &sink, &d, &info, &err));
  EXPECT(err.find("display tdisplay failed to open: test failure on request") != std::string::npos && !d);
  EXPECT(providers::openDisplay("tdisplay", "desktop", c, cfg, &sink, &d, &info, &err));
  EXPECT(d.name == "desktop" && d.builtin && info.layout == XRB_LAYOUT_MONO && !info.can_switch);
  d.reset();
  EXPECT(providers::openDisplay("tdisplay", "", c, [](const std::string&) { return std::string("{}"); }, &sink, &d, &info, &err));
  EXPECT(info.eye_width == 640 && info.layout == XRB_LAYOUT_SBS && info.can_switch == 1);
  XrbEyes eyes{sizeof(eyes)};
  d.api->poll_eyes(d.self, &eyes);
  EXPECT(approx(eyes.right[0], 0.03f) && !eyes.stale);
  EXPECT(d.api->begin_exit(d.self) == 3);
  // A platform: its configure reaches the host.
  providers::Platform p;
  EXPECT(providers::createPlatform("tplatform", c, "{}", &sink, &p, &err) && p.api->start(p.self) == 0);  EXPECT(lastLifecycle == std::to_string(XRB_LIFECYCLE_CONFIGURE) + "{\"k\":\"v\"}");
}

// --record-hands= of any provider replays as the same stream: record `simulated` the way the host
// does (channel messages into a .hands file), replay the file, compare what each delivered.
static void testRecordReplay() {
  struct Seen {
    std::vector<std::vector<uint8_t>> hands;  // XrbHand bytes per frame
    std::vector<double> captureMs;
    std::vector<std::string> status;
  };
  auto watch = [](Seen* seen, channel::Server* chan, HandRecorder* rec) {
    providers::Sink s;
    s.hands = [=](const XrbHandFrame& f) {
      seen->hands.emplace_back((const uint8_t*)f.hands, (const uint8_t*)f.hands + f.count * sizeof(XrbHand));
      seen->captureMs.push_back(f.capture_time_ms);
      if (chan && rec) {
        const std::vector<uint8_t> p = channel::encodeHands(f), m = chan->publish(channel::kHands, p.data(), p.size());
        rec->write(m.data(), m.size());
      }
    };
    s.inputStatus = [=](int st, float hz, const std::string& t) {
      seen->status.push_back(std::to_string(st) + " " + t);
      if (chan && rec) {
        const std::vector<uint8_t> p = channel::encodeStatus(st, hz, t), m = chan->publish(channel::kStatus, p.data(), p.size());
        rec->write(m.data(), m.size());
      }
    };
    return s;
  };
  plugins::Catalog none;
  std::string err;
  wchar_t tmp[MAX_PATH];
  GetTempPathW(MAX_PATH, tmp);
  const std::wstring file = std::wstring(tmp) + L"app-host-tests.hands";

  Seen live;
  channel::Server chan;
  HandRecorder rec;
  EXPECT(rec.open(file));
  providers::Sink liveSink = watch(&live, &chan, &rec);
  providers::Input sim;
  EXPECT(providers::createInput("simulated", none, R"({"hands":2,"rateHz":100})", &liveSink, &sim, &err) && sim.builtin);
  EXPECT(providers::startInput(sim, liveSink));
  Sleep(300);
  sim.api->stop(sim.self);
  rec.close();
  EXPECT(live.hands.size() >= 20 && live.status.size() == 1);
  EXPECT(!live.hands.empty() && live.hands[0].size() == 2 * sizeof(XrbHand));

  Seen replayed;
  providers::Sink replaySink = watch(&replayed, nullptr, nullptr);
  providers::Input rp;
  const nlohmann::json cfg = {{"file", narrow(file)}};
  EXPECT(providers::createInput("replay", none, cfg.dump(), &replaySink, &rp, &err) && providers::startInput(rp, replaySink));
  for (int i = 0; i < 200 && replayed.hands.size() < live.hands.size(); i++) Sleep(10);
  rp.api->stop(rp.self);
  EXPECT(replayed.status == live.status);
  EXPECT(replayed.hands == live.hands);  // byte for byte
  bool timing = replayed.captureMs.size() == live.captureMs.size();
  for (size_t i = 1; timing && i < live.captureMs.size(); i++)
    timing = std::fabs((replayed.captureMs[i] - replayed.captureMs[0]) - (live.captureMs[i] - live.captureMs[0])) < 1e-6;
  EXPECT(timing);  // same capture times, shifted as a whole

  // No file, or a missing one: the input fails with the reason.
  providers::Input bad;
  EXPECT(providers::createInput("replay", none, "{}", &replaySink, &bad, &err) && !providers::startInput(bad, replaySink));
  EXPECT(replayed.status.back().find("no recording given") != std::string::npos);
  DeleteFileW(file.c_str());
}

#include "shell_policy.h"
#include "debug_shortcut.h"

static void testShellPolicy() {
  using nlohmann::json;
  EXPECT(DebugShortcut::fromConfig(json::object()).key == 0);
  for (const auto& invalid : {"Escape", "KeyD", "Shift+KeyD", "Ctrl+Escape", "Ctrl+Ctrl+KeyD", "F25"})
    EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", invalid}}}}).key == 0);
  auto shortcut = DebugShortcut::fromConfig({{"debug", {{"shortcut", "Ctrl+KeyD"}}}});
  bool toggled = false;
  EXPECT(!shortcut.consume('D', true, false, false, false, false, &toggled));
  EXPECT(!shortcut.consume('D', true, true, true, false, false, &toggled));
  EXPECT(!shortcut.consume('D', true, true, false, false, false, &toggled, false, true));
  EXPECT(shortcut.consume('D', true, true, false, false, false, &toggled) && toggled && shortcut.visible);
  EXPECT(shortcut.consume('D', true, true, false, false, true, &toggled) && !toggled);
  EXPECT(shortcut.consume('D', false, false, false, false, false, &toggled) && !toggled);
  EXPECT(shortcut.consume('D', true, true, false, false, false, &toggled) && toggled && !shortcut.visible);
  EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", "F12"}}}}).key == 0x7b);
  EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", "Ctrl+Space"}}}}).key == 0x20);
  EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", "Alt+ArrowUp"}}}}).key == 0x26);
  EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", "Ctrl+Backquote"}}}}).key == 0xc0);
  EXPECT(DebugShortcut::fromConfig({{"debug", {{"shortcut", "Ctrl+Numpad1"}}}}).key == 0x61);
  auto enter = DebugShortcut::fromConfig({{"debug", {{"shortcut", "Ctrl+NumpadEnter"}}}});
  EXPECT(!enter.consume(0x0d, true, true, false, false, false, &toggled));
  EXPECT(enter.consume(0x0d, true, true, false, false, false, &toggled, true) && toggled);
  // Intent (the shortcut changed in Debug applies while the app runs): the panel's "k" command rebinds the shortcut,
  // the overlay stays shown, and an invalid shortcut leaves the old one listening.
  auto live = DebugShortcut::fromConfig({{"debug", {{"shortcut", "Ctrl+KeyD"}}}});
  EXPECT(live.text == "Ctrl+KeyD");
  EXPECT(live.consume('D', true, true, false, false, false, &toggled) && toggled && live.visible);
  EXPECT(live.consume('D', false, false, false, false, false, &toggled));
  EXPECT(!live.rebind("Shift+KeyF") && live.text == "Ctrl+KeyD" && live.key == 'D');
  EXPECT(live.rebind("Alt+Shift+F2") && live.text == "Alt+Shift+F2" && live.visible);
  EXPECT(!live.consume('D', true, true, false, false, false, &toggled));
  EXPECT(live.consume(0x71, true, false, true, true, false, &toggled) && toggled && !live.visible);
  PageShell shell;
  EXPECT(!shell.mayClose(true, "page-a", "page-a", "first"));
  EXPECT(!shell.registerPage("page-a", "page-b", "first"));
  EXPECT(shell.registerPage("page-a", "page-a", "first"));
  EXPECT(shell.mayClose(true, "page-a", "page-a", "first"));
  EXPECT(!shell.mayClose(false, "page-a", "page-a", "first"));
  EXPECT(!shell.accepts("page-a", "page-a", "foreign"));
  EXPECT(!shell.accepts("page-b", "page-a", "first"));
  shell.reset();
  EXPECT(!shell.accepts("page-a", "page-a", "first"));
  EXPECT(shell.registerPage("page-a", "page-a", "reload"));
  EXPECT(!shell.accepts("page-a", "page-a", "first"));
  EXPECT(shell.accepts("page-a", "page-a", "reload"));
}

static void testHandProfiles() {
  using nlohmann::json;
  const json p = {{"version", 1}, {"offsetMm", {{"x", 0}, {"y", 0}, {"z", 0}}}, {"sizeFactor", 1}, {"appearance", json::object()}};
  json e = {{"version", 1}, {"runId", "fixture-run-123456789"}, {"revision", std::string(64, 'a')}, {"sequence", 0}, {"profile", p}};
  EXPECT(handprofile::validProfile(p)); EXPECT(handprofile::validEnvelope(e));
  auto glossy = p; glossy["appearance"]["shininess"] = .4; EXPECT(handprofile::validProfile(glossy));
  glossy["appearance"]["shininess"] = 1.5; EXPECT(!handprofile::validProfile(glossy));
  auto skin = p; skin["appearance"]["meshColorLinear"] = {.8, .47, .3}; skin["appearance"]["meshBrightness"] = 2; EXPECT(handprofile::validProfile(skin));
  skin["appearance"]["meshBrightness"] = 2.5; EXPECT(!handprofile::validProfile(skin));
  skin["appearance"]["meshBrightness"] = 1; skin["appearance"]["meshColorLinear"] = {.8, .47}; EXPECT(!handprofile::validProfile(skin));
  handprofile::State state{e};
  auto newer = e; newer["sequence"] = 2; newer["profile"]["sizeFactor"] = .8;
  EXPECT(state.accept(newer)); EXPECT(!state.accept(e)); EXPECT(state.accept(newer));
  auto wrong = newer; wrong["runId"] = "foreign-run-123456789"; EXPECT(!state.accept(wrong));
  wrong = newer; wrong["profile"]["offsetMm"]["x"] = 151; EXPECT(!state.accept(wrong));
  wrong = newer; wrong["sequence"] = 2.5; EXPECT(!state.accept(wrong));
  wrong = newer; wrong["profile"]["appearance"]["jointColorLinear"] = json::array({0, 2, 1}); EXPECT(!state.accept(wrong));
  EXPECT(state.acknowledge(newer)); EXPECT(!state.acknowledge(e));
  std::string text = newer.dump(); std::vector<uint8_t> bytes(16 + text.size()); bytes[0] = handprofile::kSetProfile; bytes[1] = 2;
  memcpy(bytes.data() + 16, text.data(), text.size()); EXPECT(handprofile::decode(bytes.data(), bytes.size(), handprofile::kSetProfile) == newer);
  bytes[1] = 1; EXPECT(handprofile::decode(bytes.data(), bytes.size(), handprofile::kSetProfile).is_null());
  EXPECT(handprofile::decode(bytes.data(), 2, handprofile::kSetProfile).is_null());
}

// ---- Debug topics (debug_topics.h): validation, retention, watch lists, core topics.

static std::string declareJson(const std::string& topic, const std::string& kind = "metrics") {
  return "{\"op\":\"declare\",\"topic\":\"" + topic + "\",\"title\":\"T\",\"group\":\"G\",\"kind\":\"" + kind +
         "\",\"fields\":[{\"key\":\"fps\",\"label\":\"fps\",\"unit\":\"fps\",\"good\":57,\"warn\":30,\"max\":120}]}";
}
static std::string dataJson(const std::string& topic, const std::string& values = "{\"fps\":54}") {
  return "{\"op\":\"data\",\"topic\":\"" + topic + "\",\"t\":123456.7,\"values\":" + values + "}";
}

// Encoding, size caps, namespace and kind rejection (task 1.1).
static void testDebugValidation() {
  using channel::DebugResult;
  EXPECT(channel::kDebug == 9 && channel::kDebugControl == 106);
  EXPECT(channel::validDebugTopic("core.frame") && channel::validDebugTopic("app.my-game.score_2"));
  EXPECT(channel::validDebugTopic("plugin.x.y") && !channel::validDebugTopic("core.") && !channel::validDebugTopic("core.Frame"));
  EXPECT(!channel::validDebugTopic("core.a..b") && !channel::validDebugTopic("core.-a") && !channel::validDebugTopic("app.a."));
  EXPECT(channel::validDebugTopic("app." + std::string(60, 'a')) && !channel::validDebugTopic("app." + std::string(61, 'a')));

  channel::DebugTopics d;
  DebugResult r = d.accept(declareJson("core.frame"));
  EXPECT(r.kind == DebugResult::kDeclared && r.topic == "core.frame");
  EXPECT(d.accept(declareJson("app.thing", "record")).kind == DebugResult::kDeclared);
  EXPECT(d.accept(declareJson("app.pics", "images")).kind == DebugResult::kDeclared);
  r = d.accept(declareJson("app.chart", "chart"));
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "bad-kind" && r.logRejection);
  r = d.accept(declareJson("app.chart", "chart"));
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "bad-kind" && !r.logRejection);  // logged once per topic and reason
  r = d.accept(declareJson("plugin.x.y"));
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "namespace" && r.logRejection);
  EXPECT(d.accept(declareJson("other.thing")).reason == "namespace");
  EXPECT(d.accept(declareJson("core.Bad")).reason == "bad-topic");
  EXPECT(d.accept("{not json").reason == "malformed");
  EXPECT(d.accept("[1,2]").reason == "malformed");
  EXPECT(d.accept("{\"op\":\"paint\",\"topic\":\"core.frame\"}").reason == "bad-op");
  EXPECT(d.accept("{\"op\":\"declare\",\"topic\":\"core.x\",\"kind\":\"record\",\"group\":\"G\",\"fields\":[]}").reason == "bad-declaration");
  EXPECT(d.accept("{\"op\":\"declare\",\"topic\":\"core.x\",\"title\":\"T\",\"group\":\"G\",\"kind\":\"record\",\"fields\":[{\"key\":\"1x\"}]}").reason ==
         "bad-declaration");
  EXPECT(d.accept("{\"op\":\"declare\",\"topic\":\"core.x\",\"title\":\"T\",\"group\":\"G\",\"kind\":\"record\",\"fields\":[{\"key\":\"x\",\"good\":\"a\"}]}").reason ==
         "bad-declaration");
  EXPECT(d.accept("{\"op\":\"declare\",\"topic\":\"core.x\",\"title\":\"" + std::string(81, 't') + "\",\"group\":\"G\",\"kind\":\"record\",\"fields\":[]}").reason ==
         "bad-declaration");
  // Size cap: 16384 bytes of JSON; one byte more is rejected, the topic still named for the log.
  const std::string base = dataJson("core.frame", "{\"s\":\"\"}");
  std::string atCap = dataJson("core.frame", "{\"s\":\"\",\"pad\":\"" + std::string(channel::kDebugMaxPayload - base.size() - 9, 'x') + "\"}");
  EXPECT(atCap.size() == channel::kDebugMaxPayload);
  EXPECT(d.accept(atCap).reason == "bad-data");  // within the cap, but a string value over 200 characters
  r = d.accept(atCap + " ");
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "too-large" && r.topic == "core.frame");
  // Data: values are finite numbers, strings up to 200 characters or null; only for declared topics.
  EXPECT(d.accept(dataJson("core.frame", "{\"fps\":54,\"s\":\"" + std::string(200, 'a') + "\",\"n\":null}")).kind == DebugResult::kData);
  EXPECT(d.accept(dataJson("core.frame", "{\"fps\":[1]}")).reason == "bad-data");
  EXPECT(d.accept(dataJson("core.frame", "{\"fps\":1e999}")).kind == DebugResult::kRejected);
  EXPECT(d.accept("{\"op\":\"data\",\"topic\":\"core.frame\",\"values\":{}}").reason == "bad-data");  // no t
  r = d.accept(dataJson("app.nobody"));
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "undeclared" && r.logRejection);
  EXPECT(!d.accept(dataJson("app.nobody")).logRejection);
  // Watch: only from clients; invalid names ignored, sorted, no duplicates, at most 64.
  r = d.accept("{\"op\":\"watch\",\"topics\":[\"core.session\",\"plugin.x\",\"core.frame\",\"core.session\",7]}");
  EXPECT(r.kind == DebugResult::kWatch && r.topics == std::vector<std::string>({"core.frame", "core.session"}));
  EXPECT(d.accept("{\"op\":\"watch\",\"topics\":[\"core.frame\"]}", false).reason == "bad-op");
  std::string many = "{\"op\":\"watch\",\"topics\":[";
  for (int i = 0; i < 70; i++) many += (i ? ",\"app.t" : "\"app.t") + std::to_string(i) + "\"";
  EXPECT(d.accept(many + "]}").topics.size() == channel::kDebugMaxWatch);
  // Topic cap includes all reserved core names; a 65th is rejected, re-declaring remains valid.
  for (const char* topic : channel::kDebugReservedCoreTopics)
    EXPECT(d.accept(declareJson(topic), false).kind == DebugResult::kDeclared);
  while (d.topicCount() < channel::kDebugMaxTopics) d.accept(declareJson("app.fill" + std::to_string(d.topicCount())));
  r = d.accept(declareJson("app.one-too-many"));
  EXPECT(r.kind == DebugResult::kRejected && r.reason == "too-many-topics");
  EXPECT(d.accept(declareJson("core.frame", "record")).kind == DebugResult::kDeclared);
  EXPECT(d.topicCount() == channel::kDebugMaxTopics);
}

// Newest declaration and data per topic, replay, data only to watchers, the watched union (1.2, 1.3).
static void testDebugRetentionAndWatch() {
  channel::DebugTopics d;
  EXPECT(d.watchedJson() == "{\"op\":\"watched\",\"topics\":[]}");
  d.accept(declareJson("core.frame"));
  d.accept(declareJson("app.b", "record"));
  d.accept(declareJson("core.frame", "record"));  // the newer declaration replaces the older one
  auto decl = d.declarations();
  EXPECT(decl.size() == 2 && decl[0].first == "app.b" && decl[1].first == "core.frame" && decl[1].second == declareJson("core.frame", "record"));
  EXPECT(d.latestData("core.frame") == nullptr);
  d.accept(dataJson("core.frame", "{\"fps\":1}"));
  d.accept(dataJson("core.frame", "{\"fps\":2}"));
  EXPECT(d.latestData("core.frame") && *d.latestData("core.frame") == dataJson("core.frame", "{\"fps\":2}"));

  std::vector<std::string> added;
  EXPECT(!d.watched("core.frame"));
  EXPECT(d.setWatch(1, {"core.frame"}, &added));  // union changed
  EXPECT(added == std::vector<std::string>({"core.frame"}));
  EXPECT(d.watched("core.frame") && d.clientWatches(1, "core.frame") && !d.clientWatches(2, "core.frame"));
  EXPECT(!d.setWatch(2, {"core.frame", "bad name"}, &added));  // same union
  EXPECT(added == std::vector<std::string>({"core.frame"}) && d.clientWatches(2, "core.frame"));
  EXPECT(!d.setWatch(1, {"core.frame"}, &added) && added.empty());  // nothing new for client 1
  EXPECT(d.setWatch(2, {"core.frame", "app.b"}, &added) && added == std::vector<std::string>({"app.b"}));
  EXPECT(d.watchedJson() == "{\"op\":\"watched\",\"topics\":[\"app.b\",\"core.frame\"]}");
  EXPECT(!d.removeClient(1));  // client 2 still watches both
  EXPECT(d.removeClient(2));
  EXPECT(d.watchedTopics().empty() && !d.watched("core.frame"));
  EXPECT(!d.removeClient(3));  // never watched anything
}

// core.session's own fields as key/unit, in declared order; input in-use fields follow them.
static const std::vector<std::string> kSessionFields = {"uptime/s", "appVersion/", "clients/", "handState/", "handsHz/", "hands/", "eyeSize/", "latencyMs/ms", "frameGovernor/"};

// The Session build-version request adds the launch version below Uptime; camera streaming still follows watch state.
static void testDebugCoreTopics() {
  channel::DebugTopics d;
  EXPECT(d.accept(debugtopics::sessionDeclaration(), false).kind == channel::DebugResult::kDeclared);
  EXPECT(d.accept(debugtopics::camerasDeclaration(), false).kind == channel::DebugResult::kDeclared);
  const nlohmann::json decl = nlohmann::json::parse(debugtopics::sessionDeclaration(), nullptr, false);
  EXPECT(jsonOr(decl, "kind", "") == "record" && jsonOr(decl, "topic", "") == "core.session");
  std::vector<std::string> keys;
  for (const auto& f : decl["fields"]) keys.push_back(jsonOr(f, "key", "") + "/" + jsonOr(f, "unit", ""));
  EXPECT(keys == kSessionFields);
  EXPECT(jsonOr(decl["fields"][1], "label", "") == "Build version");
  EXPECT(jsonOr(decl["fields"][4], "label", "") == "Tracking, fps");
  const nlohmann::json cams = nlohmann::json::parse(debugtopics::camerasDeclaration(), nullptr, false);
  EXPECT(jsonOr(cams, "kind", "") == "images" && cams["fields"].is_array() && cams["fields"].empty());

  HostStatus s;
  s.uptimeS = 3.26;
  s.handState = "off";
  s.clients = 2;
  std::string text = debugtopics::sessionData(s, 1000.04, "0.1.7");
  EXPECT(d.accept(text, false).kind == channel::DebugResult::kData);
  nlohmann::json j = nlohmann::json::parse(text, nullptr, false);
  nlohmann::json v = j["values"];
  EXPECT(jsonOr(j, "topic", "") == "core.session" && std::fabs(jsonOr(j, "t", 0.0) - 1000.0) < 1e-9);
  EXPECT(std::fabs(jsonOr(v, "uptime", 0.0) - 3.3) < 1e-9 && jsonOr(v, "clients", 0) == 2 && jsonOr(v, "handState", "") == "off");
  EXPECT(jsonOr(v, "appVersion", "") == "0.1.7");
  EXPECT(jsonOr(v, "hands", -1) == 0 && jsonOr(v, "handsHz", -1.0) == 0.0 && v["eyeSize"].is_null() && v["latencyMs"].is_null());
  s.pageSeen = true;
  s.page.eyeW = 1920, s.page.eyeH = 1080, s.page.latencyMs = 21.04;
  s.handState = "running", s.handsHz = 59.96, s.handCount = 2;
  v = nlohmann::json::parse(debugtopics::sessionData(s, 1, ""), nullptr, false)["values"];
  EXPECT(v.contains("appVersion") && v["appVersion"].is_null());
  EXPECT(jsonOr(v, "eyeSize", "") == "1920x1080" && std::fabs(jsonOr(v, "latencyMs", 0.0) - 21.0) < 1e-9);
  EXPECT(std::fabs(jsonOr(v, "handsHz", 0.0) - 60.0) < 1e-9 && jsonOr(v, "hands", 0) == 2 && jsonOr(v, "handState", "") == "running");
  s.page.latencyMs = std::nan("");
  v = nlohmann::json::parse(debugtopics::sessionData(s, 1, ""), nullptr, false)["values"];
  EXPECT(v["latencyMs"].is_null() && v["pageFpsCap"].is_null() && v["frameGovernor"].is_null());
  s.pageFpsCap = 45, s.governor = "45 fps, 60 -> 45 fps (tracking slow: tracking 31 Hz, inference 30.0 ms)";
  v = nlohmann::json::parse(debugtopics::sessionData(s, 1, ""), nullptr, false)["values"];
  EXPECT(jsonOr(v, "pageFpsCap", 0) == 45 && jsonOr(v, "frameGovernor", "") == s.governor);
  EXPECT(d.accept(debugtopics::sessionData(s, 1, ""), false).kind == channel::DebugResult::kData);

  using debugtopics::cameraStreamWanted;
  EXPECT(!cameraStreamWanted(false, true, true));  // never without --camera-view=on
  EXPECT(!cameraStreamWanted(true, false, false));
  EXPECT(cameraStreamWanted(true, true, false) && cameraStreamWanted(true, false, true));
  // Watching core.cameras turns the streams on, the last watcher leaving turns them off; no restart.
  EXPECT(cameraStreamWanted(true, false, d.watched("core.cameras")) == false);
  d.setWatch(1, {"core.cameras"});
  EXPECT(cameraStreamWanted(true, false, d.watched("core.cameras")));
  d.removeClient(1);
  EXPECT(!cameraStreamWanted(true, false, d.watched("core.cameras")));
  EXPECT(cameraStreamWanted(true, true, d.watched("core.cameras")));  // kSetCameras still on
}

// The hand model engine an input reports using shows on core.session, so the Debug overlay makes a fallback to CUDA visible
// (the ask: show which hand engine ran). The lines are the ones the panel derives from a tracker setting's inUse pattern
// ^Hand models run on (CUDA|TensorRT|TensorRT \(partly\))$ with text {1}.
static void testDebugInputInUse() {
  const nlohmann::json engine = nlohmann::json::parse(R"json({"label": "Hand model engine", "lines": {
    "Hand models run on CUDA": "CUDA", "Hand models run on TensorRT": "TensorRT", "Hand models run on TensorRT (partly)": "TensorRT (partly)"}})json", nullptr, false);
  nlohmann::json config = {{"tracker", nlohmann::json::array({engine})},
                           {"replay", nlohmann::json::array({{{"label", "Recording"}, {"lines", {{"Replaying a recording", "File"}}}}})}};
  debugtopics::InputInUse inUse;
  inUse.configure(config, {"tracker"});
  EXPECT(inUse.labels() == std::vector<std::string>({"Hand model engine"}));  // replay is not a selected input
  EXPECT(inUse.values() == std::vector<std::string>({""}));
  EXPECT(!inUse.status("tracker", "Starting") && !inUse.status("replay", "Hand models run on CUDA"));
  EXPECT(inUse.values() == std::vector<std::string>({""}));
  EXPECT(inUse.status("tracker", "Hand models run on CUDA"));
  EXPECT(!inUse.status("tracker", "running") && !inUse.status("tracker", "Hand models run on CUDA"));  // later lines keep it
  EXPECT(inUse.values() == std::vector<std::string>({"CUDA"}));
  EXPECT(inUse.status("tracker", "Hand models run on TensorRT (partly)"));
  EXPECT(inUse.values() == std::vector<std::string>({"TensorRT (partly)"}));

  channel::DebugTopics d;
  const std::string declaration = debugtopics::sessionDeclaration(inUse.labels());
  EXPECT(d.accept(declaration, false).kind == channel::DebugResult::kDeclared);
  const nlohmann::json decl = nlohmann::json::parse(declaration, nullptr, false);
  const size_t inUse1 = kSessionFields.size();
  EXPECT(decl["fields"].size() == inUse1 + 1 && jsonOr(decl["fields"][inUse1], "key", "") == "inUse1" && jsonOr(decl["fields"][inUse1], "label", "") == "Hand model engine");
  EXPECT(!decl["fields"][inUse1].contains("unit"));
  HostStatus s;
  s.inUse = {""};
  std::string data = debugtopics::sessionData(s, 1, "");
  EXPECT(d.accept(data, false).kind == channel::DebugResult::kData && nlohmann::json::parse(data, nullptr, false)["values"]["inUse1"].is_null());
  s.inUse = inUse.values();
  data = debugtopics::sessionData(s, 2, "");
  EXPECT(d.accept(data, false).kind == channel::DebugResult::kData && jsonOr(nlohmann::json::parse(data, nullptr, false)["values"], "inUse1", "") == "TensorRT (partly)");

  // Two selected inputs declaring the same label name their provider, in the order the inputs were selected.
  config["tracker2"] = nlohmann::json::array({engine});
  inUse.configure(config, {"tracker2", "tracker"});
  EXPECT(inUse.labels() == std::vector<std::string>({"Hand model engine (tracker2)", "Hand model engine (tracker)"}));
  EXPECT(inUse.status("tracker", "Hand models run on TensorRT") && inUse.values() == std::vector<std::string>({"", "TensorRT"}));

  // Malformed declarations are skipped, the rest still show; at most kInUseMax labels.
  nlohmann::json loose = nlohmann::json::array({
      {{"label", "No lines"}},
      {{"label", ""}, {"lines", {{"a", "b"}}}},
      {{"label", std::string(81, 'x')}, {"lines", {{"a", "b"}}}},
      {{"label", "Only bad text"}, {"lines", {{"a", 1}, {"b", ""}, {"c", std::string(201, 'x')}}}},
      "not an object",
  });
  for (int i = 0; i < 10; ++i) loose.push_back(nlohmann::json{{"label", "Engine " + std::to_string(i)}, {"lines", {{"line " + std::to_string(i), "value"}}}});
  inUse.configure(nlohmann::json::object({{"tracker", loose}}), {"tracker"});
  const auto labels = inUse.labels();
  EXPECT(labels.size() == debugtopics::kInUseMax && labels.front() == "Engine 0" && labels.back() == "Engine 7");
  EXPECT(d.accept(debugtopics::sessionDeclaration(labels), false).kind == channel::DebugResult::kDeclared);
  inUse.configure(nlohmann::json::array(), {"tracker"});
  EXPECT(inUse.labels().empty() && !inUse.status("tracker", "Hand models run on CUDA"));
}

// A tiny WebSocket client for the loopback test (client frames masked, server frames not).
struct TestWsClient {
  SOCKET s = INVALID_SOCKET;
  bool connect(const std::string& url) {
    const size_t colon = url.rfind(':'), slash = url.find('/', colon);
    const int port = std::atoi(url.substr(colon + 1, slash - colon - 1).c_str());
    s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    sockaddr_in a{};
    a.sin_family = AF_INET;
    a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    a.sin_port = htons((u_short)port);
    if (::connect(s, (sockaddr*)&a, sizeof(a)) != 0) return false;
    const std::string req = "GET " + url.substr(slash) + " HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                            "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n";
    ::send(s, req.data(), (int)req.size(), 0);
    std::string resp;
    char c;
    DWORD timeout = 2000;
    setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeout, sizeof(timeout));
    while (resp.find("\r\n\r\n") == std::string::npos && recv(s, &c, 1, 0) == 1) resp += c;
    return resp.rfind("HTTP/1.1 101", 0) == 0;
  }
  void sendDebug(const std::string& json) {
    std::vector<uint8_t> msg(16 + json.size(), 0);
    msg[0] = channel::kDebugControl;
    msg[1] = channel::kVersion;
    memcpy(msg.data() + 16, json.data(), json.size());
    std::vector<uint8_t> f{0x82};
    if (msg.size() < 126) f.push_back(0x80 | (uint8_t)msg.size());
    else f.push_back(0x80 | 126), f.push_back((uint8_t)(msg.size() >> 8)), f.push_back((uint8_t)msg.size());
    const uint8_t mask[4] = {1, 2, 3, 4};
    f.insert(f.end(), mask, mask + 4);
    for (size_t i = 0; i < msg.size(); i++) f.push_back(msg[i] ^ mask[i & 3]);
    ::send(s, (const char*)f.data(), (int)f.size(), 0);
  }
  bool recvAll(uint8_t* b, size_t n) {
    while (n) {
      const int r = recv(s, (char*)b, (int)n, 0);
      if (r <= 0) return false;
      b += r, n -= r;
    }
    return true;
  }
  // Reads messages for up to `ms` and returns the kDebug JSON ones; stops early once `until` arrives.
  std::vector<std::string> read(int ms, const std::string& until = "") {
    std::vector<std::string> out;
    const ULONGLONG end = GetTickCount64() + ms;
    for (ULONGLONG now; (now = GetTickCount64()) < end;) {
      const DWORD timeout = (DWORD)(end - now);
      setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeout, sizeof(timeout));
      uint8_t h[2];
      if (!recvAll(h, 2)) break;
      uint64_t len = h[1] & 127;
      if (len == 126) {
        uint8_t e[2];
        if (!recvAll(e, 2)) break;
        len = e[0] << 8 | e[1];
      } else if (len == 127) {
        uint8_t e[8];
        if (!recvAll(e, 8)) break;
        len = 0;
        for (uint8_t x : e) len = len << 8 | x;
      }
      std::vector<uint8_t> p((size_t)len);
      if (len && !recvAll(p.data(), p.size())) break;
      if (p.size() < 16 || p[0] != channel::kDebug) continue;
      out.emplace_back(p.begin() + 16, p.end());
      if (!until.empty() && out.back() == until) break;
    }
    return out;
  }
  void close() {
    if (s != INVALID_SOCKET) closesocket(s);
    s = INVALID_SOCKET;
  }
};

static bool contains(const std::vector<std::string>& v, const std::string& s) { return std::find(v.begin(), v.end(), s) != v.end(); }

// The same through a real channel::Server on loopback with two clients.
static void testDebugChannelLoopback() {
  channel::Server srv;
  std::mutex m;
  std::vector<std::vector<std::string>> unions;
  srv.onDebugWatch = [&](const std::vector<std::string>& topics) {
    std::lock_guard<std::mutex> g(m);
    unions.push_back(topics);
  };
  auto lastUnionIs = [&](const std::vector<std::string>& expected) {  // waits up to a second
    for (int i = 0; i < 100; i++) {
      {
        std::lock_guard<std::mutex> g(m);
        if (!unions.empty() && unions.back() == expected) return true;
      }
      Sleep(10);
    }
    return false;
  };
  EXPECT(srv.start());
  const std::string declTest = declareJson("core.test", "record"), data1 = dataJson("core.test", "{\"fps\":1}"),
                    data2 = dataJson("core.test", "{\"fps\":2}");
  EXPECT(srv.publishDebug(declTest) && srv.publishDebug(data1));
  EXPECT(srv.publishDebug(declareJson("plugin.x.y")) && !srv.publishDebug(dataJson("core.nobody")));
  EXPECT(!srv.publishDebug("{\"op\":\"watch\",\"topics\":[\"core.test\"]}"));  // the host does not watch

  const std::string watchedNone = "{\"op\":\"watched\",\"topics\":[]}", watchedTest = "{\"op\":\"watched\",\"topics\":[\"core.test\"]}";
  TestWsClient a, b;
  EXPECT(a.connect(srv.url()));
  std::vector<std::string> got = a.read(1500, watchedNone);  // replay: declarations, then the watched state
  EXPECT(contains(got, declTest) && contains(got, watchedNone) && !contains(got, data1));

  a.sendDebug("{\"op\":\"watch\",\"topics\":[\"core.test\"]}");
  got = a.read(1500, watchedTest);
  EXPECT(contains(got, data1) && contains(got, watchedTest));  // the newest data at once, then the new union
  EXPECT(lastUnionIs({"core.test"}));
  EXPECT(srv.debugWatched("core.test") && !srv.debugWatched("core.other"));

  EXPECT(b.connect(srv.url()));
  got = b.read(1500, watchedTest);
  EXPECT(contains(got, declTest) && contains(got, watchedTest) && !contains(got, data1));
  EXPECT(srv.publishDebug(data2));
  got = a.read(1500, data2);
  EXPECT(contains(got, data2));
  // b publishes its own topics; a namespace outside app./core. and undeclared data go nowhere.
  const std::string declB = declareJson("app.b");
  b.sendDebug(declareJson("plugin.x.y"));
  b.sendDebug(dataJson("app.undeclared"));
  b.sendDebug(declB);
  got = a.read(1500, declB);
  EXPECT(contains(got, declB) && got.size() == 1);
  got = b.read(400);  // b sees its own declaration, never core.test data (it does not watch it)
  EXPECT(contains(got, declB) && !contains(got, data2));

  a.close();  // the only watcher leaves: the union is empty again
  got = b.read(1500, watchedNone);
  EXPECT(contains(got, watchedNone));
  for (int i = 0; i < 100 && srv.debugWatched("core.test"); i++) Sleep(10);
  EXPECT(!srv.debugWatched("core.test"));
  EXPECT(lastUnionIs({}));
  b.close();
  srv.stop();
}

// A counter source with scripted values; counts every read.
struct FakeCounters : machine::CounterSource {
  int reads = 0, closes = 0;
  uint64_t idle = 0, total = 0;
  machine::Read cpu = machine::Read::kOk, gpu = machine::Read::kNotReady, mem = machine::Read::kOk, vram = machine::Read::kOk,
                drv = machine::Read::kOk;
  double gpuPercent = 0;
  // Read by localDrives() on a PC with a 1 TB system drive and a second 1 TB drive.
  std::vector<machine::Drive> driveList{{'C', 347585683456ull, 1022580748288ull}, {'D', 241888145408ull, 1024208138240ull}};
  machine::Read cpuTimes(uint64_t* i, uint64_t* t) override { reads++; *i = idle, *t = total; return cpu; }
  machine::Read memory(uint64_t* u, uint64_t* t) override { reads++; *u = 8ull << 30, *t = 32ull << 30; return mem; }
  machine::Read gpuLoad(double* p) override { reads++; *p = gpuPercent; return gpu; }
  machine::Read videoMemory(uint64_t* u, uint64_t* t) override { reads++; *u = 2ull << 30, *t = 12ull << 30; return vram; }
  machine::Read drives(std::vector<machine::Drive>* out) override { reads++; *out = driveList; return drv; }
  void close() override { closes++; }
};

static void testMachineTopic() {
  channel::DebugTopics d;
  EXPECT(d.accept(machine::machineDeclaration(), false).kind == channel::DebugResult::kDeclared);
  const nlohmann::json decl = nlohmann::json::parse(machine::machineDeclaration(), nullptr, false);
  EXPECT(jsonOr(decl, "topic", "") == "core.machine" && jsonOr(decl, "kind", "") == "metrics");
  std::vector<std::string> keys;
  for (const auto& f : decl["fields"]) keys.push_back(jsonOr(f, "key", ""));
  EXPECT(keys == std::vector<std::string>({"cpu", "gpu", "memoryUsed", "memoryTotal", "videoMemoryUsed", "videoMemoryTotal"}));

  FakeCounters c;
  std::vector<std::string> logs;
  machine::MachineSampler s(&c, [&](const std::string& line) { logs.push_back(line); });
  // Not watched: no counter is read, nothing is published.
  EXPECT(s.tick(false, 0).empty() && s.tick(false, 1000).empty() && c.reads == 0 && c.closes == 0);
  // Watching starts: the first sample has memory but no CPU or GPU load yet (two samples needed).
  c.idle = 1000, c.total = 2000;
  std::string text = s.tick(true, 2000);
  EXPECT(d.accept(text, false).kind == channel::DebugResult::kData);
  nlohmann::json v = nlohmann::json::parse(text, nullptr, false)["values"];
  EXPECT(!v.contains("cpu") && !v.contains("gpu"));
  EXPECT(v["memoryUsed"].get<uint64_t>() == (8ull << 30) && v["memoryTotal"].get<uint64_t>() == (32ull << 30));
  EXPECT(v["videoMemoryUsed"].get<uint64_t>() == (2ull << 30) && v["videoMemoryTotal"].get<uint64_t>() == (12ull << 30));
  // Each drive's used and total space under its letter, from the first sample on (the Machine card's drive rows).
  EXPECT(v.value("driveCUsed", 0ull) == 347585683456ull && v.value("driveCTotal", 0ull) == 1022580748288ull);
  EXPECT(v.value("driveDUsed", 0ull) == 241888145408ull && v.value("driveDTotal", 0ull) == 1024208138240ull);
  EXPECT(v.size() == 8);
  // One second later: 400 busy of 1000 -> 40 %, and the GPU rate is ready.
  c.idle = 1600, c.total = 3000, c.gpu = machine::Read::kOk, c.gpuPercent = 63.47;
  v = nlohmann::json::parse(s.tick(true, 3000), nullptr, false)["values"];
  EXPECT(std::fabs(jsonOr(v, "cpu", -1.0) - 40.0) < 1e-9 && std::fabs(jsonOr(v, "gpu", -1.0) - 63.5) < 1e-9);
  EXPECT(logs.empty());
  // Watching stops: the source is closed once, and nothing is read until watching starts again.
  const int reads = c.reads;
  EXPECT(s.tick(false, 4000).empty() && s.tick(false, 5000).empty() && c.closes == 1 && c.reads == reads && !s.active());
  // Watching again warms up again: no CPU value from the stale sample before.
  c.idle = 5000, c.total = 9000;
  v = nlohmann::json::parse(s.tick(true, 6000), nullptr, false)["values"];
  EXPECT(!v.contains("cpu") && v.contains("gpu"));

  // A failing GPU counter: omitted, logged once, the others keep updating.
  FakeCounters f;
  f.gpu = machine::Read::kFailed;
  logs.clear();
  machine::MachineSampler g(&f, [&](const std::string& line) { logs.push_back(line); });
  f.idle = 0, f.total = 100;
  g.tick(true, 0);
  for (int i = 1; i <= 3; i++) {
    f.idle += 50, f.total += 100;
    text = g.tick(true, i * 1000.0);
    EXPECT(d.accept(text, false).kind == channel::DebugResult::kData);
    v = nlohmann::json::parse(text, nullptr, false)["values"];
    EXPECT(!v.contains("gpu") && std::fabs(jsonOr(v, "cpu", -1.0) - 50.0) < 1e-9 && v.contains("memoryUsed") && v.contains("videoMemoryUsed"));
  }
  EXPECT(logs.size() == 1 && logs[0].find("GPU load") != std::string::npos);
  // Every counter failing: an empty values object, still valid data; each failure logged once.
  f.cpu = f.mem = f.vram = f.drv = machine::Read::kFailed;
  for (int i = 0; i < 3; i++) {
    text = g.tick(true, 9000.0 + i);
    EXPECT(d.accept(text, false).kind == channel::DebugResult::kData);
    EXPECT(nlohmann::json::parse(text, nullptr, false)["values"].empty());
  }
  EXPECT(logs.size() == 5 && logs[4].find("drives") != std::string::npos);

  // The thread: samples only while watched, publishes through the callback, stops cleanly.
  {
    auto source = std::make_unique<FakeCounters>();
    FakeCounters* raw = source.get();
    std::atomic<bool> watched{false};
    std::mutex m;
    std::vector<std::string> published;
    machine::MachineTopic topic;
    topic.start(std::move(source), [&] { return watched.load(); },
                [&](const std::string& data) { std::lock_guard<std::mutex> lock(m); published.push_back(data); },
                [] { return 1.0; }, nullptr);
    topic.wake();
    Sleep(100);
    {
      std::lock_guard<std::mutex> lock(m);
      EXPECT(published.empty() && raw->reads == 0);
    }
    watched = true;
    topic.wake();  // watching started: sampled at once, not a second later
    Sleep(200);
    {
      std::lock_guard<std::mutex> lock(m);
      EXPECT(published.size() == 1);
    }
    topic.stop();
  }
}

// The Machine card's drive rows come from localDrives(): on the computer running the tests, the drive Windows is on is
// listed once, in letter order, with the space the system's cluster counts give for it.
static void testLocalDrives() {
  std::vector<machine::Drive> drives{{'Z', 1, 2}};
  EXPECT(machine::localDrives(&drives) == machine::Read::kOk);
  wchar_t windows[MAX_PATH]{};
  EXPECT(GetWindowsDirectoryW(windows, MAX_PATH) > 2 && windows[1] == L':');
  const char system = char(towupper(windows[0]));
  const wchar_t root[] = {windows[0], L':', L'\\', 0};
  DWORD sectorsPerCluster = 0, bytesPerSector = 0, freeClusters = 0, clusters = 0;
  EXPECT(GetDiskFreeSpaceW(root, &sectorsPerCluster, &bytesPerSector, &freeClusters, &clusters));
  const uint64_t cluster = uint64_t(sectorsPerCluster) * bytesPerSector;
  const uint64_t total = cluster * clusters, used = total - cluster * freeClusters;
  int listed = 0;
  for (size_t i = 0; i < drives.size(); i++) {
    const machine::Drive& d = drives[i];
    EXPECT(d.letter >= 'A' && d.letter <= 'Z' && d.total > 0 && d.used <= d.total);
    if (i > 0) EXPECT(drives[i - 1].letter < d.letter);
    if (d.letter != system) continue;
    listed++;
    // Other programs write to the system drive between the two reads, so its used space may have moved a little.
    const uint64_t apart = d.used > used ? d.used - used : used - d.used;
    EXPECT(d.total == total && apart < (1ull << 30));
  }
  EXPECT(listed == 1);
  // Each volume once: no listed letter is a subst, and no two listed letters reach the same volume.
  std::set<std::wstring> volumes;
  for (const machine::Drive& d : drives) {
    const wchar_t letterRoot[] = {wchar_t(d.letter), L':', L'\\', 0}, name[] = {wchar_t(d.letter), L':', 0};
    wchar_t device[MAX_PATH]{}, volume[MAX_PATH]{};
    EXPECT(QueryDosDeviceW(name, device, MAX_PATH) && wcsncmp(device, L"\\??\\", 4) != 0);
    if (GetVolumeNameForVolumeMountPointW(letterRoot, volume, MAX_PATH)) EXPECT(volumes.insert(volume).second);
  }
}

// The choice of letters, from what a PC with C:, D: and subst P: D:\ reports for each fixed letter: P: names "\??\D:",
// reaches D:'s volume and that volume's own letter is D: (volume ids changed). The Machine card lists C: and D:, each once.
static void testDistinctVolumes() {
  const std::vector<machine::DriveLetter> recorded = {
      {'C', L"\\Device\\HarddiskVolume4", L"\\\\?\\Volume{8c1f2b44-0a5e-4c3d-9b71-2e6d5a904c11}\\", 'C', 347592548352ull, 1022580748288ull},
      {'D', L"\\Device\\HarddiskVolume1", L"\\\\?\\Volume{3e7a9d10-6b42-4f85-a0c3-91d4b8e25f07}\\", 'D', 241888145408ull, 1024208138240ull},
      {'P', L"\\??\\D:", L"\\\\?\\Volume{3e7a9d10-6b42-4f85-a0c3-91d4b8e25f07}\\", 'D', 241888145408ull, 1024208138240ull},
  };
  const std::vector<machine::Drive> drives = machine::distinctVolumes(recorded);
  EXPECT(drives.size() == 2);
  EXPECT(drives.size() > 0 && drives[0].letter == 'C' && drives[0].used == 347592548352ull && drives[0].total == 1022580748288ull);
  EXPECT(drives.size() > 1 && drives[1].letter == 'D' && drives[1].used == 241888145408ull && drives[1].total == 1024208138240ull);
}

static void testGpuCounters() {
  const std::string luid = machine::luidKey(0, 0xD1A5);
  EXPECT(luid == "luid_0x00000000_0x0000D1A5");
  EXPECT(machine::luidKey(-1, 0x10) == "luid_0xFFFFFFFF_0x00000010");
  const std::vector<std::pair<std::string, double>> engines = {
      {"pid_100_luid_0x00000000_0x0000D1A5_phys_0_eng_0_engtype_3D", 30},
      {"pid_200_luid_0x00000000_0x0000D1A5_phys_0_eng_0_engtype_3D", 25},
      {"pid_100_luid_0x00000000_0x0000D1A5_phys_0_eng_3_engtype_VideoDecode", 70},
      {"pid_100_luid_0x00000000_0x0000AAAA_phys_0_eng_0_engtype_3D", 99},  // another adapter
      {"garbage", 50},
  };
  double p = -1;
  EXPECT(machine::gpuEngineLoad(engines, luid, &p) && std::fabs(p - 70) < 1e-9);  // the busiest engine
  EXPECT(machine::gpuEngineLoad({{"pid_1_luid_0x00000000_0x0000D1A5_phys_0_eng_0_engtype_3D", 80},
                                 {"pid_2_luid_0x00000000_0x0000D1A5_phys_0_eng_0_engtype_3D", 45}},
                                luid, &p) &&
         p == 100);
  EXPECT(machine::gpuEngineLoad(engines, "", &p) && std::fabs(p - 99) < 1e-9);
  EXPECT(!machine::gpuEngineLoad(engines, "luid_0x00000000_0x00000001", &p));
  double sum = 0;
  EXPECT(machine::adapterSum({{"luid_0x00000000_0x0000D1A5_phys_0", 1000}, {"luid_0x00000000_0x0000D1A5_phys_1", 24},
                              {"luid_0x00000000_0x0000AAAA_phys_0", 5000}},
                             luid, &sum) &&
         sum == 1024);
  EXPECT(!machine::adapterSum({}, luid, &sum));
}

static void testSystemRecord() {
  channel::DebugTopics d;
  EXPECT(d.accept(machine::systemDeclaration(), false).kind == channel::DebugResult::kDeclared);
  machine::SystemInfo s;
  s.screenW = 3840, s.screenH = 2160, s.refreshHz = 60, s.windowW = 3840, s.windowH = 2160;
  s.gpu = "Test GPU", s.cpu = "Test CPU", s.cores = 16, s.memoryBytes = 34359738368ull, s.os = "Windows 11 (build 26300)";
  s.display = "desktop", s.view = "3D", s.input = "none";
  const std::string text = machine::systemData(s, 12.34);
  EXPECT(d.accept(text, false).kind == channel::DebugResult::kData);
  nlohmann::json v = nlohmann::json::parse(text, nullptr, false)["values"];
  EXPECT(jsonOr(v, "screen", "") == "3840x2160 @ 60 Hz" && jsonOr(v, "window", "") == "3840x2160");
  EXPECT(jsonOr(v, "gpu", "") == "Test GPU" && jsonOr(v, "cpu", "") == "Test CPU" && jsonOr(v, "cores", 0) == 16);
  EXPECT(jsonOr(v, "memory", "") == "32.0 GB" && jsonOr(v, "os", "") == "Windows 11 (build 26300)");
  EXPECT(jsonOr(v, "display", "") == "desktop" && jsonOr(v, "view", "") == "3D" && jsonOr(v, "input", "") == "none");
  // The view switch republishes with the current view; the channel keeps the newest for late clients.
  s.view = "2D";
  EXPECT(d.accept(machine::systemData(s, 20), false).kind == channel::DebugResult::kData);
  const std::string* latest = d.latestData("core.system");
  EXPECT(latest && jsonOr(nlohmann::json::parse(*latest, nullptr, false)["values"], "view", "") == "2D");
  // Unknown parts are null.
  v = nlohmann::json::parse(machine::systemData(machine::SystemInfo{}, 0), nullptr, false)["values"];
  EXPECT(v["screen"].is_null() && v["gpu"].is_null() && v["cores"].is_null() && v["memory"].is_null());
  EXPECT(machine::formatGigabytes(1536ull << 20) == "1.5 GB");
}

#include "page_channel_tests.h"
#include "recorded_input_authority_tests.h"
#include "recorded_input_lane_tests.h"
#include "recorded_mouse_tests.h"
#include "hand_timeline.h"
#include <fstream>

static void testHandTimelineFiles() {
  using namespace handtimeline;
  std::atomic<bool> cancel{false};
  wchar_t id[33]{};
  swprintf_s(id, L"%032lx", GetCurrentProcessId());
  EXPECT(validTicket(id) && !validTicket(L"../trace.json"));
  EXPECT(!publishFile(LR"(\\.\pipe\diagnostic)", id, "never write", cancel));
  wchar_t testRoot[1024]{};
  const DWORD len = GetEnvironmentVariableW(L"APP_TEST_ROOT", testRoot, _countof(testRoot));
  if (len && len < _countof(testRoot)) {
    auto root = std::filesystem::canonical(testRoot).make_preferred();
    if (!root.has_filename()) root = root.parent_path();
    const auto dir = root / (L"hand-timeline-" + std::wstring(id));
    const auto pending = dir / (L"pending-" + std::wstring(id));
    std::error_code error;
    const bool created = std::filesystem::create_directory(dir, error);
    EXPECT(created);
    if (!created) return; // A collision is not ours to write or remove.
    {
      FileHandle existing(CreateFileW(pending.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr));
      EXPECT(static_cast<bool>(existing));
      if (!existing) return;
      DWORD bytes = 0;
      EXPECT(WriteFile(existing.get(), "untouched", 9, &bytes, nullptr) && bytes == 9);
    }
    EXPECT(!publishFile(root, id, "cannot overwrite", cancel));
    { std::ifstream existing(pending); std::string text; existing >> text; EXPECT(text == "untouched"); }
    std::filesystem::remove(pending);
    std::filesystem::remove(dir);
    const bool published = publishFile(root, id, "numeric trace", cancel);
    EXPECT(published);
    if (!published) return;
    { std::ifstream ready(dir / L"trace.json"); std::string text; std::getline(ready, text); EXPECT(text == "numeric trace"); }
    EXPECT(!std::filesystem::exists(pending));
    std::filesystem::remove(dir / L"trace.json");
    std::filesystem::remove(dir);
  } else if (GetEnvironmentVariableW(L"APP_REQUIRE_HAND_TIMELINE_FIXTURE", nullptr, 0)) {
    std::fputs("Hand-timeline export fixture requires managed APP_TEST_ROOT\n", stderr);
    EXPECT(false);
  } else std::puts("Hand-timeline file fixture skipped: run in managed APP_TEST_ROOT");

  // Simulate a filesystem call that does not return until *after* writer destruction.
  auto release = std::make_shared<std::atomic<bool>>(false);
  auto cancelled = std::make_shared<std::atomic<bool>>(false);
  const auto begin = std::chrono::steady_clock::now();
  {
    WriterTask task([release, cancelled](WriterTask::Control& control) {
      while (!*release) Sleep(5);
      *cancelled = control.cancel.load();
    });
  }
  EXPECT(std::chrono::steady_clock::now() - begin < std::chrono::seconds(2));
  *release = true;
  for (int i = 0; i < 100 && !*cancelled; ++i) Sleep(5);
  EXPECT(cancelled->load());
}

static void testHandTimeline() {
  using namespace handtimeline;
  const auto full = ImageCopy::submitted(3, 100, 100, 100, 100);
  const auto overlap = ImageCopy::submitted(4, 99, 100, 100, 100);
  EXPECT(full.id == 3 && full.whole);
  EXPECT(overlap.id == 4 && !overlap.whole);
  Buffer buffer(2);
  buffer.put({copy, overlap.id, 9, overlap.whole, 0, 1});
  buffer.put({present, 11, overlap.id, overlap.whole, 0, 2});
  buffer.put({present, 12, overlap.id, overlap.whole, 0, 3});
  const auto events = buffer.finish();
  EXPECT(events.size() == 2 && buffer.drops(present) == 1);
  EXPECT(events.size() == 2 && events[1].b == events[0].a && !events[1].c);
  EXPECT(!buffer.active());
  PageQuota quota;
  for (uint32_t i = 0; i < PageQuota::maxRecords; ++i) EXPECT(quota.next() == PageQuota::data);
  EXPECT(quota.next() == PageQuota::unknownTail);
  for (int i = 0; i < 9; ++i) EXPECT(quota.next() == PageQuota::discard);
  Buffer pageTrace;
  pageTrace.markPageTailUnknown(); // Bridge admitted, but no positive end-of-stream marker.
  pageTrace.finish();             // Cutoff can precede an in-flight quota notification.
  EXPECT(pageTrace.pageTailUnknown() && pageTrace.drops(pageIpc) == 0);
  EXPECT(!buffer.pageTailUnknown()); // No page bridge, so no renderer tail.
  // The PC checks measure how evenly the drawn wrist steps (docs/pc-checks.md): a page sends each drawn and each tracker
  // wrist with its position, and no other joint. This one is left of, below and in front of the panel centre.
  const double drawnLeft[9] = {drawnWrist, 7, 3, 1, 120.5, 189.5, -0.0425, -0.0071, 0.31};
  EXPECT(validPageRecord(drawnLeft, 9));
  const Event wrist = pageEvent(2, drawnLeft, 9);
  EXPECT(wrist.kind == drawnWrist && wrist.a == 2 && wrist.b == 7 && wrist.c == 3 && wrist.d == 1);
  EXPECT(wrist.um[0] == -42500 && wrist.um[1] == -7100 && wrist.um[2] == 310000);
  std::ostringstream wristLine;
  wristLine.imbue(std::locale::classic());
  wristLine << std::setprecision(17);
  writeEvent(wristLine, wrist);
  EXPECT(wristLine.str() == "[17,2,7,3,1,120.5,189.5,-42500,-7100,310000]");
  const double drawTiming[6] = {draw, 7, 1, 0, 120.5, 126.25};
  EXPECT(validPageRecord(drawTiming, 6));
  std::ostringstream drawLine;
  drawLine << std::setprecision(17);
  writeEvent(drawLine, pageEvent(2, drawTiming, 6));
  EXPECT(drawLine.str() == "[12,2,7,1,0,120.5,126.25]");
  const double wristWithoutPosition[6] = {poseWrist, 7, 3, 0, 120.5, 0};
  const double drawWithPosition[9] = {draw, 7, 1, 0, 120.5, 126.25, 0, 0, 0};
  const double pastBound[9] = {poseWrist, 7, 3, 0, 120.5, 0, 0, 100.5, 0};
  const double noId[9] = {poseWrist, 0, 3, 0, 120.5, 0, 0, 0, 0};
  const double notANumber[9] = {poseWrist, 7, 3, 0, 120.5, 0, std::nan(""), 0, 0};
  const double beforeClock[9] = {poseWrist, 7, 3, 0, -1, 0, 0, 0, 0};
  const double dropOnlyKind[6] = {pageIpc, 7, 0, 0, 120.5, 0};
  EXPECT(!validPageRecord(wristWithoutPosition, 6) && !validPageRecord(drawWithPosition, 9) && !validPageRecord(pastBound, 9));
  EXPECT(!validPageRecord(noId, 9) && !validPageRecord(notANumber, 9) && !validPageRecord(beforeClock, 9) && !validPageRecord(dropOnlyKind, 6));
  PresentMatches matches;
  matches.present(12, 1); matches.present(13, 3);  // attempt 2 failed
  EXPECT(matches.take(11) == 0 && matches.take(12) == 1 && matches.take(12) == 0);
  matches.disjoint();
  EXPECT(matches.take(13) == 0);
  matches.present(14, 4); matches.present(14 + 128, 5);
  EXPECT(matches.take(14) == 0 && matches.take(14 + 128) == 5);
  Buffer provider(10);
  for (uint32_t cam : {0u, 1u}) {
    providerTiming(provider, 2, {sizeof(XrbHandTimingV1), XRB_HAND_TIMING_CAMERA, cam, 7, 0, 100.0 + cam, 0});
    providerTiming(provider, 2, {sizeof(XrbHandTimingV1), XRB_HAND_TIMING_MEMBER, cam, 7, 19, 102, 0});
  }
  providerTiming(provider, 2, {sizeof(XrbHandTimingV1), XRB_HAND_TIMING_INFERENCE, 0, 0, 19, 103, 113});
  provider.put({raw, 2, 1, 19, 0, 114, 101});  // genuine empty observation
  provider.put({wire, 2, 1, 599, 0, 115});
  const auto trace = provider.finish();
  EXPECT(trace.size() == 7);
  EXPECT(trace.size() == 7 && trace[0].b != trace[2].b && trace[0].c == trace[2].c);
  EXPECT(trace.size() == 7 && trace[4].b == trace[5].c && trace[5].b == trace[6].b);
}

// The selected screen of a managed run, with scripted observations: what Windows says changes between the steps.
static void testMonitorPlacement() {
  using placement::Outcome;
  const std::wstring panelA = L"\\\\?\\DISPLAY#AAA0001#5&1&0&UID1#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}";
  const std::string a = placement::targetKey(panelA), b = placement::targetKey(L"\\\\?\\DISPLAY#BBB0002#5&1&0&UID2#{e6f07b5f}");
  std::wstring lower = panelA;
  for (wchar_t& c : lower) if (c >= L'A' && c <= L'Z') c = wchar_t(c + 32);
  // The same value as monitorTargetKey() in the control panel (monitors.test.ts holds the same pair).
  EXPECT(placement::targetKey(L"\\\\?\\DISPLAY#XRB0001#1&2&3&UID4#{00000000}") == "f8486f64e2438a3eaf16df0f1dad802093949fb4c9fa7f066b8f125c6c5fa171");
  EXPECT(placement::validKey(a) && a != b && placement::targetKey(lower) == a);
  EXPECT(placement::targetKey(L"").empty() && placement::targetKey(L"short").empty() && placement::targetKey(L"with a space in it").empty() && placement::targetKey(std::wstring(128, L'x')).empty());
  const RECT left{0, 0, 1920, 1080}, right{1920, 0, 3840, 1080};
  const placement::Screen one{left, L"\\\\.\\DISPLAY1", a}, two{right, L"\\\\.\\DISPLAY2", b}, unknown{left, L"\\\\.\\DISPLAY1", ""};
  EXPECT(placement::resolve(a, {two, one}).outcome == Outcome::ok && placement::resolve(b, {one, two}).rect.left == 1920);
  EXPECT(placement::resolve(a, {two}).outcome == Outcome::unavailable && placement::resolve(a, {unknown}).outcome == Outcome::unavailable);
  EXPECT(placement::resolve(a, {one, {right, L"\\\\.\\DISPLAY2", a}}).outcome == Outcome::ambiguous);
  EXPECT(placement::resolve("", {unknown}).outcome == Outcome::unavailable && placement::resolve("0", {one}).outcome == Outcome::unavailable);

  struct Run { Outcome outcome; int created = 0, shown = 0; RECT rect{}; };
  // screens[n] is what the n-th look finds (the last one stays); the window is on `device` at each look at it.
  auto run = [&](std::vector<std::vector<placement::Screen>> screens, std::vector<std::wstring> device) {
    Run r; size_t look = 0, at = 0;
    const placement::Observations observe{[&] { return screens[(std::min)(look++, screens.size() - 1)]; }, [&](HWND) { return device[(std::min)(at++, device.size() - 1)]; }};
    r.outcome = placement::place(b, observe, [&](const RECT& rect) { r.created++; r.rect = rect; return HWND(1); }, [&] { r.shown++; }).outcome;
    return r;
  };
  Run r = run({{one, two}}, {L"\\\\.\\display2"});
  EXPECT(r.outcome == Outcome::ok && r.created == 1 && r.shown == 1 && r.rect.left == 1920);
  // Renumbered: the same display under another name and position.
  r = run({{{left, L"\\\\.\\DISPLAY1", b}, {right, L"\\\\.\\DISPLAY2", a}}}, {L"\\\\.\\DISPLAY1"});
  EXPECT(r.outcome == Outcome::ok && r.rect.left == 0);
  // Gone or replaced under the same name since the display opened: no window at all.
  r = run({{one}}, {L"\\\\.\\DISPLAY1"});
  EXPECT(r.outcome == Outcome::unavailable && !r.created && !r.shown);
  r = run({{one, {right, L"\\\\.\\DISPLAY2", a}}}, {L"\\\\.\\DISPLAY2"});
  EXPECT(r.outcome == Outcome::unavailable && !r.created);
  // Replaced, cloned or disconnected once the window exists: it is never shown.
  r = run({{one, two}, {one, {right, L"\\\\.\\DISPLAY2", ""}}}, {L"\\\\.\\DISPLAY2"});
  EXPECT(r.outcome == Outcome::unavailable && r.created == 1 && !r.shown);
  r = run({{one, two}, {{left, L"\\\\.\\DISPLAY1", b}, two}}, {L"\\\\.\\DISPLAY2"});
  EXPECT(r.outcome == Outcome::ambiguous && !r.shown);
  // Windows put the window elsewhere, or moved it while it was shown.
  r = run({{one, two}}, {L"\\\\.\\DISPLAY1"});
  EXPECT(r.outcome == Outcome::mismatch && !r.shown);
  r = run({{one, two}}, {L"\\\\.\\DISPLAY2", L"\\\\.\\DISPLAY1"});
  EXPECT(r.outcome == Outcome::mismatch && r.shown == 1);
  r = run({{one, two}}, {L""});
  EXPECT(r.outcome == Outcome::mismatch && !r.shown);

  const std::string launch(32, 'a');
  EXPECT(placement::record(launch, Outcome::ok) == "@monitor-placement {\"v\":1,\"launch\":\"" + launch + "\",\"ok\":true}");
  EXPECT(placement::record(launch, Outcome::mismatch) == "@monitor-placement {\"v\":1,\"launch\":\"" + launch + "\",\"ok\":false,\"code\":\"mismatch\"}");
  EXPECT(placement::validLaunch(launch) && !placement::validLaunch("a") && !placement::validLaunch(std::string(32, 'G')));

  // The built-in display itself: a managed screen that is not there refuses to open, the primary and a number still open.
  if (placement::live().screens().empty()) return;  // no display in this session
  plugins::Catalog catalog;
  providers::Sink sink;
  auto open = [&](const std::string& config, XrbDisplayInfo* info, std::string* error) {
    providers::Display display;
    return providers::openDisplay("desktop", "desktop", catalog, [&](const std::string&) { return config; }, &sink, &display, info, error);
  };
  XrbDisplayInfo info{};
  std::string error;
  EXPECT(open("{}", &info, &error) && info.has_monitor == 1);
  const int primaryLeft = info.monitor_left, primaryRight = info.monitor_right;
  EXPECT(open("{\"monitor\":99}", &info, &error) && info.monitor_left == primaryLeft && info.monitor_right == primaryRight);
  EXPECT(!open("{\"monitor\":0,\"managedMonitor\":\"" + std::string(64, '0') + "\"}", &info, &error) && error.find("selected monitor") != std::string::npos);
  EXPECT(!open("{\"managedMonitor\":0}", &info, &error));
}

// Intent (saved plan, part 1): packaged apps share one data folder chosen from the package's app.json before the log opens,
// the app's earlier folder moves in whole, and a conflict or a failed move never destroys data.
static void testSharedDataFolder() {
  EXPECT(logx::validDataFolder("Apps") && logx::validDataFolder("Acme Station"));
  for (const char* bad : {"", "..", ".", "..\\Windows", "a/b", "C:", "Apps.", "con", "NUL.txt", "lpt1"})
    EXPECT(!logx::validDataFolder(bad));
  EXPECT(!logx::validDataFolder(std::string(65, 'x')));

  wchar_t testRoot[1024]{};
  const DWORD len = GetEnvironmentVariableW(L"APP_TEST_ROOT", testRoot, _countof(testRoot));
  if (!len || len >= _countof(testRoot)) { std::printf("Shared data folder check skipped: APP_TEST_ROOT is not set\n"); return; }
  const std::filesystem::path root = std::filesystem::path(testRoot) / (L"shared-data-" + std::to_wstring(GetCurrentProcessId()));
  std::error_code ec;
  std::filesystem::remove_all(root, ec);
  std::filesystem::create_directories(root / L"config", ec);
  auto write = [](const std::filesystem::path& file, const char* text) {
    std::filesystem::create_directories(file.parent_path());
    std::ofstream(file, std::ios::binary) << text;
  };
  auto read = [](const std::filesystem::path& file) { std::ifstream in(file, std::ios::binary); std::string text; std::getline(in, text); return text; };

  // The early read takes only `dataFolder`, and only a valid name.
  const auto appJson = (root / L"config" / L"app.json").wstring();
  write(appJson, R"({"display":"desktop","dataFolder":"Acme","plugins":{}})");
  bool rejected = true;
  EXPECT(hostcfg::earlyDataFolder(appJson, &rejected) == "Acme" && !rejected);
  write(appJson, R"({"dataFolder":"..\\escape"})");
  EXPECT(hostcfg::earlyDataFolder(appJson, &rejected).empty() && rejected);
  write(appJson, R"({"display":"desktop"})");
  EXPECT(hostcfg::earlyDataFolder(appJson, &rejected).empty() && !rejected);
  EXPECT(hostcfg::earlyDataFolder((root / L"missing.json").wstring(), &rejected).empty() && !rejected);

  const std::wstring base = (root / L"local").wstring();
  logx::DataMove move{};
  // No shared folder in the package: the app's own folder, as before.
  EXPECT(logx::packagedDataDir(base, L"demo", L"", &move) == base + L"\\demo" && move == logx::DataMove::None);

  // The app's earlier folder moves whole: its saved choices arrive, and the old place is gone.
  write(root / L"local" / L"demo" / L"cef_cache" / L"Local Storage" / L"choice", "kept");
  write(root / L"local" / L"demo" / L"logs" / L"host.log", "old log");
  EXPECT(logx::packagedDataDir(base, L"demo", L"Apps", &move) == base + L"\\Apps\\demo" && move == logx::DataMove::Moved);
  EXPECT(read(root / L"local" / L"Apps" / L"demo" / L"cef_cache" / L"Local Storage" / L"choice") == "kept");
  EXPECT(!std::filesystem::exists(root / L"local" / L"demo"));
  // A second start finds nothing to move.
  EXPECT(logx::packagedDataDir(base, L"demo", L"Apps", &move) == base + L"\\Apps\\demo" && move == logx::DataMove::None);

  // A target that already exists wins; the earlier folder stays exactly as it was.
  write(root / L"local" / L"other" / L"cef_cache" / L"choice", "old");
  write(root / L"local" / L"Apps" / L"other" / L"cef_cache" / L"choice", "new");
  EXPECT(logx::packagedDataDir(base, L"other", L"Apps", &move) == base + L"\\Apps\\other" && move == logx::DataMove::Conflict);
  EXPECT(read(root / L"local" / L"other" / L"cef_cache" / L"choice") == "old");
  EXPECT(read(root / L"local" / L"Apps" / L"other" / L"cef_cache" / L"choice") == "new");

  // A failed move keeps the app on its earlier folder with its data intact: here a held file blocks the rename.
  write(root / L"local" / L"held" / L"cef_cache" / L"choice", "held");
  {
    const auto held = (root / L"local" / L"held" / L"cef_cache" / L"choice").wstring();
    HANDLE lock = CreateFileW(held.c_str(), GENERIC_READ, 0, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    EXPECT(lock != INVALID_HANDLE_VALUE);
    EXPECT(logx::packagedDataDir(base, L"held", L"Apps", &move) == base + L"\\held" && move == logx::DataMove::Failed);
    CloseHandle(lock);
  }
  EXPECT(read(root / L"local" / L"held" / L"cef_cache" / L"choice") == "held");
  EXPECT(!std::filesystem::exists(root / L"local" / L"Apps" / L"held"));

  // A folder without the host's own children may be another publisher's shared folder: never moved.
  write(root / L"local" / L"Shared" / L"someapp" / L"cef_cache" / L"choice", "theirs");
  EXPECT(logx::packagedDataDir(base, L"Shared", L"Apps", &move) == base + L"\\Apps\\Shared" && move == logx::DataMove::None);
  EXPECT(read(root / L"local" / L"Shared" / L"someapp" / L"cef_cache" / L"choice") == "theirs");

  // The panel's per-app log folder takes the logs; caches stay in the data folder.
  SetEnvironmentVariableW(L"APP_HOST_LOG_DIR", (root / L"logs" / L"app").c_str());
  EXPECT(logx::logDir(L"D:\\data") == (root / L"logs" / L"app").wstring());
  SetEnvironmentVariableW(L"APP_HOST_LOG_DIR", nullptr);
  EXPECT(logx::logDir(L"D:\\data") == L"D:\\data\\logs");
  std::filesystem::remove_all(root, ec);
}

// The sizes the video recorder admits, and a real Media Foundation encode of synthetic frames to a fragmented MP4.
static std::vector<std::pair<std::string, size_t>> topLevelBoxes(const std::vector<uint8_t>& bytes, size_t* complete) {
  std::vector<std::pair<std::string, size_t>> boxes;
  size_t at = 0;
  while (at + 8 <= bytes.size()) {
    const size_t size = (size_t(bytes[at]) << 24) | (size_t(bytes[at + 1]) << 16) | (size_t(bytes[at + 2]) << 8) | bytes[at + 3];
    if (size < 8 || at + size > bytes.size()) break;
    boxes.emplace_back(std::string(reinterpret_cast<const char*>(&bytes[at + 4]), 4), at);
    at += size;
  }
  *complete = at;
  return boxes;
}

static std::vector<uint8_t> readAll(const std::wstring& path) {
  std::vector<uint8_t> bytes;
  if (FILE* f = _wfopen(path.c_str(), L"rb")) {
    uint8_t chunk[65536];
    for (size_t n; (n = fread(chunk, 1, sizeof chunk, f)) > 0;) bytes.insert(bytes.end(), chunk, chunk + n);
    fclose(f);
  }
  return bytes;
}

struct Decoded {
  UINT32 w = 0, h = 0;
  std::vector<LONGLONG> stamps;
  std::vector<std::array<uint8_t, 4>> top, bottom;  // BGRA a quarter of the way down and three quarters down, at the chosen quarter of the width
};

// Every decoded picture of an MP4: its time and two pixels, through the same Media Foundation path a player takes. Bounded by
// `limit` reads. `rightQuarter` samples three quarters of the way across instead of one quarter.
// Reads every picture back through the layout the decoder negotiated, never an assumed one: padded rows, a bottom-up stride
// and rows below the picture are all honoured, so a marker's place is independent of how the decoder lays its pictures out.
static bool decodeAll(const std::wstring& path, bool rightQuarter, Decoded* out, int limit = 4000) {
  Microsoft::WRL::ComPtr<IMFAttributes> attributes;
  MFCreateAttributes(&attributes, 1);
  attributes->SetUINT32(MF_SOURCE_READER_ENABLE_VIDEO_PROCESSING, TRUE);
  Microsoft::WRL::ComPtr<IMFSourceReader> reader;
  if (FAILED(MFCreateSourceReaderFromURL(path.c_str(), attributes.Get(), &reader))) return false;
  const DWORD video = static_cast<DWORD>(MF_SOURCE_READER_FIRST_VIDEO_STREAM);
  Microsoft::WRL::ComPtr<IMFMediaType> native;
  if (FAILED(reader->GetNativeMediaType(video, 0, &native)) || FAILED(MFGetAttributeSize(native.Get(), MF_MT_FRAME_SIZE, &out->w, &out->h))) return false;
  Microsoft::WRL::ComPtr<IMFMediaType> want;
  MFCreateMediaType(&want);
  want->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
  want->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32);
  if (FAILED(reader->SetCurrentMediaType(video, nullptr, want.Get()))) return false;
  UINT32 codedW = 0, codedH = 0;
  LONG stride = 0;
  const auto negotiate = [&]() {
    Microsoft::WRL::ComPtr<IMFMediaType> got;
    if (FAILED(reader->GetCurrentMediaType(video, &got)) || FAILED(MFGetAttributeSize(got.Get(), MF_MT_FRAME_SIZE, &codedW, &codedH)) || codedW != out->w || codedH < out->h) return false;
    stride = static_cast<LONG>(static_cast<INT32>(MFGetAttributeUINT32(got.Get(), MF_MT_DEFAULT_STRIDE, codedW * 4)));
    return true;
  };
  if (!negotiate()) return false;
  for (int reads = 0; reads < limit; reads++) {
    DWORD flags = 0;
    LONGLONG stamp = 0;
    Microsoft::WRL::ComPtr<IMFSample> sample;
    if (FAILED(reader->ReadSample(video, 0, nullptr, &flags, &stamp, &sample))) return false;
    if (flags & MF_SOURCE_READERF_ENDOFSTREAM) return !out->stamps.empty();
    if ((flags & MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED) && !negotiate()) return false;
    if (!sample) continue;
    Microsoft::WRL::ComPtr<IMFMediaBuffer> buffer;
    if (FAILED(sample->ConvertToContiguousBuffer(&buffer))) return false;
    Microsoft::WRL::ComPtr<IMF2DBuffer> flat;
    Microsoft::WRL::ComPtr<IMF2DBuffer2> flat2;
    BYTE* first = nullptr;
    BYTE* base = nullptr;
    DWORD span = 0;
    LONG pitch = stride;
    DWORD length = 0;
    bool twoD = false;
    if (SUCCEEDED(buffer.As(&flat2)) && SUCCEEDED(flat2->Lock2DSize(MF2DBuffer_LockFlags_Read, &first, &pitch, &base, &span))) { twoD = true; flat = flat2; }
    else if (SUCCEEDED(buffer.As(&flat)) && SUCCEEDED(flat->Lock2D(&first, &pitch))) { twoD = true; if (pitch > 0 && SUCCEEDED(flat->GetContiguousLength(&span))) base = first; }
    if (!twoD && FAILED(buffer->Lock(&first, nullptr, &length))) return false;
    const size_t step = static_cast<size_t>(pitch < 0 ? -static_cast<int64_t>(pitch) : pitch);
    const bool whole = step >= size_t(out->w) * 4 && (twoD ? videorec::rowsFit(base, span, first, pitch, static_cast<int>(out->h), size_t(out->w) * 4) : length >= step * (codedH - 1) + size_t(out->w) * 4);
    if (whole) {
      // Row 0 is the top of the picture: a 2D lock already walks the right way, a flat bottom-up buffer starts at its last row.
      const auto at = [&](size_t row, size_t x) { return twoD ? first + static_cast<ptrdiff_t>(row) * pitch + x * 4 : first + (pitch < 0 ? codedH - 1 - row : row) * step + x * 4; };
      const size_t x = rightQuarter ? out->w * 3 / 4 : out->w / 4;
      std::array<uint8_t, 4> t{}, b{};
      memcpy(t.data(), at(out->h / 4, x), 4);
      memcpy(b.data(), at(out->h * 3 / 4, x), 4);
      out->stamps.push_back(stamp);
      out->top.push_back(t);
      out->bottom.push_back(b);
    }
    if (twoD) flat->Unlock2D(); else buffer->Unlock();
    if (!whole) return false;
  }
  return false;
}

static bool isColour(const std::array<uint8_t, 4>& px, int b, int g, int r) { return std::abs(px[0] - b) < 70 && std::abs(px[1] - g) < 70 && std::abs(px[2] - r) < 70; }

// The first picture a player shows after seeking to `positionMs`, read through the same source reader: its time and the pixel a
// quarter of the way down and across (`rightQuarter`: three quarters across). False when the seek or the read fails.
static bool seekDecoded(const std::wstring& path, LONGLONG positionMs, bool rightQuarter, LONGLONG* stampOut, std::array<uint8_t, 4>* pixel) {
  Microsoft::WRL::ComPtr<IMFAttributes> attributes;
  MFCreateAttributes(&attributes, 1);
  attributes->SetUINT32(MF_SOURCE_READER_ENABLE_VIDEO_PROCESSING, TRUE);
  Microsoft::WRL::ComPtr<IMFSourceReader> reader;
  if (FAILED(MFCreateSourceReaderFromURL(path.c_str(), attributes.Get(), &reader))) return false;
  const DWORD video = static_cast<DWORD>(MF_SOURCE_READER_FIRST_VIDEO_STREAM);
  Microsoft::WRL::ComPtr<IMFMediaType> want;
  MFCreateMediaType(&want);
  want->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
  want->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32);
  if (FAILED(reader->SetCurrentMediaType(video, nullptr, want.Get()))) return false;
  Microsoft::WRL::ComPtr<IMFMediaType> got;
  UINT32 w = 0, h = 0;
  if (FAILED(reader->GetCurrentMediaType(video, &got)) || FAILED(MFGetAttributeSize(got.Get(), MF_MT_FRAME_SIZE, &w, &h))) return false;
  const LONG stride = static_cast<LONG>(static_cast<INT32>(MFGetAttributeUINT32(got.Get(), MF_MT_DEFAULT_STRIDE, w * 4)));
  PROPVARIANT position;
  PropVariantInit(&position);
  position.vt = VT_I8;
  position.hVal.QuadPart = positionMs * 10000;
  if (FAILED(reader->SetCurrentPosition(GUID_NULL, position))) return false;
  for (int reads = 0; reads < 400; reads++) {
    DWORD flags = 0;
    LONGLONG stamp = 0;
    Microsoft::WRL::ComPtr<IMFSample> sample;
    if (FAILED(reader->ReadSample(video, 0, nullptr, &flags, &stamp, &sample)) || (flags & MF_SOURCE_READERF_ENDOFSTREAM)) return false;
    if (!sample) continue;
    Microsoft::WRL::ComPtr<IMFMediaBuffer> buffer;
    if (FAILED(sample->ConvertToContiguousBuffer(&buffer))) return false;
    Microsoft::WRL::ComPtr<IMF2DBuffer> flat;
    BYTE* first = nullptr;
    LONG pitch = stride;
    DWORD length = 0;
    const bool twoD = SUCCEEDED(buffer.As(&flat)) && SUCCEEDED(flat->Lock2D(&first, &pitch));
    if (!twoD && FAILED(buffer->Lock(&first, nullptr, &length))) return false;
    const size_t step = static_cast<size_t>(pitch < 0 ? -static_cast<int64_t>(pitch) : pitch), row = h / 4, x = rightQuarter ? w * 3 / 4 : w / 4;
    const BYTE* at = twoD ? first + static_cast<ptrdiff_t>(row) * pitch + x * 4 : first + (pitch < 0 ? h - 1 - row : row) * step + x * 4;
    memcpy(pixel->data(), at, 4);
    if (twoD) flat->Unlock2D(); else buffer->Unlock();
    *stampOut = stamp;
    return true;
  }
  return false;
}

// The presentation duration the container itself reports, which a player's seek bar uses.
static double containerDurationMs(const std::wstring& path) {
  Microsoft::WRL::ComPtr<IMFSourceReader> reader;
  if (FAILED(MFCreateSourceReaderFromURL(path.c_str(), nullptr, &reader))) return -1;
  PROPVARIANT value;
  PropVariantInit(&value);
  const HRESULT hr = reader->GetPresentationAttribute(static_cast<DWORD>(MF_SOURCE_READER_MEDIASOURCE), MF_PD_DURATION, &value);
  const double ms = SUCCEEDED(hr) && value.vt == VT_UI8 ? static_cast<double>(value.uhVal.QuadPart) / 10000.0 : -1;
  PropVariantClear(&value);
  return ms;
}

// Intent: review finding decode-export-with-negotiated-layout. A row read is bounded by the span the decoder says is readable,
// for a downward and an upward pitch, with padded rows, and a buffer that is shorter than the picture is refused.
static void testRowsFit() {
  std::vector<unsigned char> buffer(4096);
  const unsigned char* b = buffer.data();
  EXPECT(videorec::rowsFit(b, 4096, b, 64, 64, 64));            // exactly 64 rows of 64 bytes
  EXPECT(videorec::rowsFit(b, 4096, b, 80, 50, 64));            // padded rows: 49 * 80 + 64 = 3984
  EXPECT(!videorec::rowsFit(b, 4096, b, 80, 52, 64));           // 51 * 80 + 64 = 4144 runs past the buffer
  EXPECT(videorec::rowsFit(b, 4096, b + 4032, -64, 64, 64));    // bottom-up: scanline 0 is the last row in memory
  EXPECT(!videorec::rowsFit(b, 4096, b + 4032, -64, 65, 64));   // one row too many walks off the start
  EXPECT(!videorec::rowsFit(b, 4096, b + 4064, 64, 1, 64));     // the first row itself is cut short
  EXPECT(!videorec::rowsFit(b, 4096, b, 64, 0, 64) && !videorec::rowsFit(nullptr, 4096, b, 64, 1, 64) && !videorec::rowsFit(b, 32, b, 64, 1, 64));
}

// A side-by-side clip made on the CPU: 60 pictures, a one second gap, then 60 more. The left eye is blue over green and the
// right eye red over yellow; from picture 90 the top of the left eye is cyan and of the right eye magenta, so a picture's time
// and which eye and which way up it is can each be read back.
static bool writeSbsClip(const std::wstring& path, int w, int h, std::vector<LONGLONG>* stamps) {
  videorec::BgraWriter writer;
  std::string why;
  if (!writer.open(path, w, h, &why)) return false;
  std::vector<uint8_t> frame(size_t(w) * h * 4);
  for (int i = 0; i < 120; i++) {
    const bool late = i >= 90;
    for (int y = 0; y < h; y++)
      for (int x = 0; x < w; x++) {
        uint8_t* p = &frame[(size_t(y) * w + x) * 4];
        const bool left = x < w / 2, top = y < h / 2;
        p[0] = left ? (top ? 255 : 0) : (top && late ? 255 : 0);
        p[1] = top ? (left && late ? 255 : 0) : 255;
        p[2] = left ? 0 : 255;
        p[3] = 255;
      }
    const LONGLONG stamp = (i < 60 ? i : i + 30) * 10000000LL / 30;
    stamps->push_back(stamp);
    if (!writer.write(frame.data(), stamp, 10000000LL / 30, &why)) return false;
  }
  return writer.finish(&why);
}

// What the live GPU recording could not prove on this machine, counted so the run never reports green for a recording it did not make.
static int g_liveNotProven = 0;

static Microsoft::WRL::ComPtr<ID3D11Texture2D> makeTestPage(ID3D11Device* device, ID3D11DeviceContext* context, int w, int h) {
  std::vector<uint8_t> pixels(size_t(w) * h * 4);
  for (int y = 0; y < h; y++)
    for (int x = 0; x < w; x++) {
      uint8_t* p = &pixels[(size_t(y) * w + x) * 4];
      const bool left = x < w / 2, top = y < h / 2;
      p[0] = left && top ? 255 : 0;
      p[1] = top ? 0 : 255;
      p[2] = left ? 0 : 255;
      p[3] = 255;
    }
  D3D11_TEXTURE2D_DESC desc{};
  desc.Width = w;
  desc.Height = h;
  desc.MipLevels = desc.ArraySize = 1;
  desc.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
  desc.SampleDesc = {1, 0};
  desc.BindFlags = D3D11_BIND_SHADER_RESOURCE;
  Microsoft::WRL::ComPtr<ID3D11Texture2D> page;
  if (FAILED(device->CreateTexture2D(&desc, nullptr, &page))) return nullptr;
  context->UpdateSubresource(page.Get(), 0, nullptr, pixels.data(), UINT(w) * 4, 0);
  return page;
}

struct StillOutcome {
  bool started = false, proven = false, ended = false;
  videorec::Result result;
  videorec::Mode mode;
};

// Records a page that never repaints: it is submitted once, and again only when the recorder asks for it (after each size that
// opens). `injected` first-frame conversions fail on purpose; the clip is stopped `holdMs` after its first picture.
static StillOutcome recordStill(ID3D11Device* device, ID3D11DeviceContext* context, ID3D11Texture2D* page, int w, int h, bool stereo, const std::wstring& path, int injected, double holdMs) {
  StillOutcome o;
  videorec::Recorder rec;
  std::string reason;
  videorec::failNextFirstFrames(injected);
  o.started = rec.start(path, device, w, h, stereo, &reason);
  if (!o.started) { videorec::failNextFirstFrames(0); return o; }
  const double first = 1000.0;
  for (const auto began = std::chrono::steady_clock::now(); !o.proven && !o.ended && std::chrono::steady_clock::now() - began < std::chrono::seconds(60);) {
    const bool wrote = !rec.takeFrameRequest() || rec.write({device, context, page, first}, &reason);
    o.proven = rec.proven();
    // A refused write is the app's cue to end the clip, as the host's own loop does.
    if (!wrote && !o.proven) { o.result = rec.stop(first); o.ended = true; break; }
    o.ended = !o.proven && rec.poll(&o.result);
    if (!o.proven && !o.ended) std::this_thread::sleep_for(std::chrono::milliseconds(10));
  }
  videorec::failNextFirstFrames(0);
  if (o.proven) { o.mode = rec.mode(); o.result = rec.stop(first + holdMs); }
  else if (!o.ended) rec.cancel();
  return o;
}

static void testVideoRecorder() {
  testRowsFit();
  EXPECT(videorec::fitSize(1923, 1081, false).width == 1922 && videorec::fitSize(1923, 1081, false).height == 1080);
  EXPECT(videorec::fitSize(3843, 1081, true).width == 3840);
  EXPECT(videorec::admit(3840, 1080, true).empty());
  // Too wide for the encoder at its own size: the paired 2560 x 720 step-down is the only candidate, never a split or one eye.
  EXPECT(videorec::admit(7680, 2160, true).empty());
  EXPECT(videorec::candidateSizes(7680, 2160, true).size() == 1 && videorec::candidateSizes(7680, 2160, true)[0] == (videorec::Size{2560, 720}));
  EXPECT(videorec::candidateSizes(3840, 1080, true).size() == 2 && videorec::candidateSizes(1280, 360, true).size() == 1);
  EXPECT(videorec::candidateSizes(1920, 1080, false).size() == 1 && videorec::candidateSizes(7680, 2160, false).empty());
  EXPECT(!videorec::admit(7680, 2160, false).empty());
  EXPECT(!videorec::admit(8, 8, false).empty());
  EXPECT(videorec::bitrateFor(1920, 1080) == 9331200);
  EXPECT(videorec::bitrateFor(3840, 1080) == 18662400);
  EXPECT(videorec::bitrateFor(64, 64) == 2000000 && videorec::bitrateFor(4096, 2304) == 40000000);

  // A folder of this run alone, so the clean-up never touches another run's files.
  const std::wstring dir = (std::filesystem::temp_directory_path() / (L"xrb-video-test-" + std::to_wstring(GetCurrentProcessId()) + L"-" + std::to_wstring(GetTickCount64()))).wstring();
  std::filesystem::create_directories(dir);
  CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  MFStartup(MF_VERSION, MFSTARTUP_LITE);

  // Offline export runs wherever Media Foundation has a software H.264 encoder, so it is proven without a GPU.
  {
    const std::wstring path = dir + L"\\sbs.mp4";
    std::vector<LONGLONG> stamps;
    EXPECT(writeSbsClip(path, 1280, 360, &stamps));
    const std::vector<uint8_t> before = readAll(path);
    videorec::ClipProbe probes[2];
    for (const bool right : {false, true}) {
      const std::wstring out = dir + (right ? L"\\right.mp4" : L"\\left.mp4");
      std::string why;
      videorec::ClipProbe& probe = probes[right ? 1 : 0];
      const bool exported = videorec::exportEye(path, out, right, &why, 240000, &probe);
      // Intent: the Debug Tests Station comparison reads a clip through this probe, so it is proven on a clip whose pictures are known.
      EXPECT(probe.pictures >= stamps.size() && std::fabs(probe.firstMs - stamps.front() / 10000.0) < 1.0 && probe.widestGapMs < 70.0 && probe.seekedMs >= 1900.0);
      if (!exported) std::printf("exportEye refused: %s\n", why.c_str());
      EXPECT(exported && why.empty());
      Decoded eye;
      const bool decoded = decodeAll(out, false, &eye);
      // The decoder fills the one second gap with held pictures, so a clip decodes to more pictures than it holds samples:
      // what must hold is that every written picture time is decoded, and that nothing runs before the first or past the last.
      EXPECT(decoded && eye.w == 640 && eye.h == 360 && eye.stamps.size() >= stamps.size());
      if (!decoded) continue;
      for (const LONGLONG written : stamps) {
        bool found = false;
        for (const LONGLONG got : eye.stamps) found = found || std::llabs(got - written) < 5000;
        EXPECT(found);
      }
      EXPECT(std::llabs(eye.stamps.front() - stamps.front()) < 5000 && eye.stamps.back() < stamps.back() + 2 * 333333);
      EXPECT(isColour(eye.top.front(), right ? 0 : 255, 0, right ? 255 : 0));
      EXPECT(isColour(eye.top.back(), right ? 255 : 255, right ? 0 : 255, right ? 255 : 0));
      EXPECT(isColour(eye.bottom.front(), 0, 255, right ? 255 : 0) && isColour(eye.bottom.back(), 0, 255, right ? 255 : 0));
    }
    // The two eyes of the fixture hold different colours, so a probe that read the wrong half would show the same colour twice.
    int apart = 0;
    for (int c = 0; c < 3; c++) apart = (std::max)(apart, std::abs(static_cast<int>(probes[0].colours[0][c]) - static_cast<int>(probes[1].colours[0][c])));
    EXPECT(apart > 40);
    EXPECT(readAll(path) == before);  // the source is never touched
    // Intent: review finding build-approved-station-comparison. An exported eye is read back through the same decode as a source
    // clip: reading the saved left eye whole gives the colour the source's left half decoded to, so the file a person saves is what is checked.
    {
      videorec::ClipProbe saved;
      std::string why;
      EXPECT(videorec::exportEye(dir + L"\\left.mp4", dir + L"\\left-read.mp4", false, &why, 240000, &saved, true) && why.empty());
      EXPECT(saved.pictures >= stamps.size());
      for (int c = 0; c < 3; c++) EXPECT(std::abs(static_cast<int>(saved.colours[0][c]) - static_cast<int>(probes[0].colours[0][c])) <= 8);
      Decoded again;
      EXPECT(decodeAll(dir + L"\\left-read.mp4", false, &again) && again.w == 640 && isColour(again.top.front(), 255, 0, 0));
    }
    std::string slow;
    EXPECT(!videorec::exportEye(path, dir + L"\\late.mp4", true, &slow, 0) && slow.find("too long") != std::string::npos && !std::filesystem::exists(dir + L"\\late.mp4"));
    std::string refused;
    EXPECT(!videorec::exportEye(dir + L"\\absent.mp4", dir + L"\\never.mp4", false, &refused) && !refused.empty() && !std::filesystem::exists(dir + L"\\never.mp4"));
    EXPECT(!videorec::exportEye(path, dir + L"\\left.mp4", false, &refused) && refused.find("already exists") != std::string::npos);  // an existing output is never replaced

    // A file cut inside its last fragment still holds every fragment before it, and a player decodes them.
    size_t complete = 0;
    const auto boxes = topLevelBoxes(before, &complete);
    size_t cutAt = 0;
    for (size_t i = 0; i < boxes.size(); i++) if (boxes[i].first == "moof") cutAt = boxes[i].second;
    EXPECT(complete == before.size() && cutAt > 0);
    if (cutAt > 0) {
      std::vector<uint8_t> cut(before.begin(), before.begin() + cutAt + 7);
      FILE* f = _wfopen((dir + L"\\cut.mp4").c_str(), L"wb");
      if (f) { fwrite(cut.data(), 1, cut.size(), f); fclose(f); }
      Decoded recovered;
      Decoded whole;
      EXPECT(decodeAll(path, false, &whole));
      EXPECT(decodeAll(dir + L"\\cut.mp4", false, &recovered) && recovered.stamps.size() > 0 && recovered.stamps.size() < whole.stamps.size());
    }
  }

  // The live GPU path needs a hardware D3D11 device and a hardware H.264 encoder. A machine without them proves the refusal
  // (no file left behind) and says the encode is not proven; that is never a pass.
  Microsoft::WRL::ComPtr<ID3D11Device> device;
  Microsoft::WRL::ComPtr<ID3D11DeviceContext> context;
  if (FAILED(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT | D3D11_CREATE_DEVICE_VIDEO_SUPPORT, nullptr, 0, D3D11_SDK_VERSION, &device, nullptr, &context))) {
    std::printf("NOT PROVEN: no hardware D3D11 device here, so the live GPU recording was not run\n");
    g_liveNotProven++;
  } else {
    struct Case { const char* name; bool stereo, paired; int w, h; };
    for (const Case mode : {Case{"mono", false, false, 1280, 360}, Case{"side by side", true, false, 1280, 360}, Case{"paired step-down", true, true, 7680, 2160}}) {
      const bool paired = mode.paired;
      const int w = mode.w, h = mode.h;
      std::vector<uint8_t> pixels(size_t(w) * h * 4);
      for (int y = 0; y < h; y++)
        for (int x = 0; x < w; x++) {
          uint8_t* p = &pixels[(size_t(y) * w + x) * 4];
          const bool left = x < w / 2, top = y < h / 2;
          p[0] = left && top ? 255 : 0;
          p[1] = top ? 0 : 255;
          p[2] = left ? 0 : 255;
          p[3] = 255;
        }
      D3D11_TEXTURE2D_DESC desc{};
      desc.Width = w;
      desc.Height = h;
      desc.MipLevels = desc.ArraySize = 1;
      desc.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
      desc.SampleDesc = {1, 0};
      desc.BindFlags = D3D11_BIND_SHADER_RESOURCE;
      Microsoft::WRL::ComPtr<ID3D11Texture2D> page;
      EXPECT(SUCCEEDED(device->CreateTexture2D(&desc, nullptr, &page)));
      if (!page) continue;
      context->UpdateSubresource(page.Get(), 0, nullptr, pixels.data(), UINT(w) * 4, 0);
      const std::wstring path = dir + L"\\" + (paired ? L"live-paired.mp4" : mode.stereo ? L"live-sbs.mp4" : L"live-mono.mp4");
      videorec::Recorder rec;
      std::string reason;
      const bool began = rec.start(path, device.Get(), w, h, mode.stereo, &reason);
      EXPECT(began);
      if (!began) continue;
      videorec::Result refused;
      bool proven = false, ended = false;
      for (int i = 0; i < 150 && !ended; i++) {
        EXPECT(rec.write({device.Get(), context.Get(), page.Get(), 1000.0 + i * (1000.0 / 30)}, &reason));
        if (!proven) {
          // The encoder opens on the worker and converts the first frame there; a quiet page is submitted again when a size opens.
          // Wait for that frame to be accepted, or for the clip to end without one.
          for (const auto first = std::chrono::steady_clock::now(); !proven && !ended && std::chrono::steady_clock::now() - first < std::chrono::seconds(60);) {
            if (rec.takeFrameRequest()) EXPECT(rec.write({device.Get(), context.Get(), page.Get(), 1000.0 + i * (1000.0 / 30)}, &reason));
            proven = rec.proven();
            ended = !proven && rec.poll(&refused);
            if (!proven && !ended) std::this_thread::sleep_for(std::chrono::milliseconds(10));
          }
          if (!proven) { std::printf("NOT PROVEN (%s): no size took a first frame: %s\n", mode.name, refused.reason.c_str()); g_liveNotProven++; break; }
          EXPECT(rec.mode().paired == paired && rec.mode().size.height == (paired ? 720 : 360));
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(33));
      }
      if (!proven) {
        if (!ended) rec.cancel();
        EXPECT(!std::filesystem::exists(path));  // a clip that took no real frame leaves no file
        continue;
      }
      const auto stopAt = std::chrono::steady_clock::now();
      const videorec::Result result = rec.stop(6100.0);
      EXPECT(std::chrono::steady_clock::now() - stopAt < std::chrono::seconds(16));
      EXPECT(result.ok && result.recorded && result.frames >= 100);
      // The last picture is held to the stop: the clip runs from its first picture to 6100 ms plus one frame, whatever was dropped.
      EXPECT(std::fabs(result.durationMs - (5100.0 + 1000.0 / 30)) < 1.0);
      Decoded left, right;
      const bool decoded = decodeAll(path, false, &left) && decodeAll(path, true, &right);
      EXPECT(decoded && left.w == UINT32(paired ? 2560 : 1280) && left.stamps.size() == result.frames);
      EXPECT(result.width == (paired ? 2560 : 1280));
      if (decoded) EXPECT(isColour(left.top.front(), 255, 0, 0) && isColour(left.bottom.front(), 0, 255, 0) && isColour(right.top.front(), 0, 0, 255));
      if (decoded) {
        // Cadence and drops, read from the decoded clip: a 30 fps page lands about a frame apart, and what the writer saw is what it reports.
        EXPECT(result.frames + result.dropped >= 120);
        LONGLONG widest = 0;
        for (size_t i = 1; i < left.stamps.size(); i++) widest = (std::max)(widest, left.stamps[i] - left.stamps[i - 1]);
        EXPECT(widest > 0 && widest <= 4 * (10000000LL / 30));
        // A viewer's timed seek: 3 s in shows a picture from just before it, with the page's own colours.
        LONGLONG shown = 0;
        std::array<uint8_t, 4> pixel{};
        const LONGLONG target = left.stamps.front() + 30000000LL;
        EXPECT(seekDecoded(path, target / 10000, false, &shown, &pixel) && shown <= target + 3 * (10000000LL / 30) && shown >= target - 15000000LL && isColour(pixel, 255, 0, 0));
      }
    }

    // Intent: review findings bound-native-encoding and capture-static-page-and-timeline. A first-frame failure at the page's own
    // size moves one still page to the paired size, which is accepted and recorded from that same page; a failure at the last
    // size ends the clip with no file; and a clip stopped at its first picture is complete. All of it is read from the decoded file.
    if (g_liveNotProven == 0) {
      auto page = makeTestPage(device.Get(), context.Get(), 3840, 1080);
      EXPECT(page != nullptr);
      if (page) {
        const std::wstring stepped = dir + L"\\stepped.mp4";
        const StillOutcome one = recordStill(device.Get(), context.Get(), page.Get(), 3840, 1080, true, stepped, 1, 3000.0);
        EXPECT(one.started && one.proven && one.mode.paired && one.mode.size.width == 2560 && one.mode.size.height == 720);
        EXPECT(one.result.ok && one.result.recorded && one.result.frames >= 1);
        EXPECT(std::fabs(one.result.durationMs - (3000.0 + 1000.0 / 30)) < 1.0);
        Decoded still;
        EXPECT(decodeAll(stepped, false, &still) && still.w == 2560 && !still.stamps.empty() && isColour(still.top.front(), 255, 0, 0));
        // The picture is held across the 3 s the page never repainted: the first picture is seekable and the container reports the held length.
        std::array<uint8_t, 4> pixel{};
        LONGLONG shownAt = 0;
        EXPECT(seekDecoded(stepped, 20, false, &shownAt, &pixel) && isColour(pixel, 255, 0, 0));
        // A seek well inside the hold lands on the held picture, not past the end of the stream.
        for (const LONGLONG ms : {1500LL, 2900LL}) EXPECT(seekDecoded(stepped, ms, false, &shownAt, &pixel) && isColour(pixel, 255, 0, 0));
        EXPECT(std::fabs(containerDurationMs(stepped) - 3000.0) < 2.0);  // the held picture is in the container's own timeline

        const std::wstring failed = dir + L"\\failed.mp4";
        const StillOutcome two = recordStill(device.Get(), context.Get(), page.Get(), 3840, 1080, true, failed, 2, 1000.0);
        EXPECT(two.started && !two.proven && two.ended && !two.result.recorded && !two.result.ok && !two.result.reason.empty());
        EXPECT(!std::filesystem::exists(failed));  // no size took a first frame: nothing is left behind
        // Intent: review finding bound-native-encoding. A second first-frame failure that arrives while the first picture is still
        // being written asks for a retry nobody needs: the accepted clip is kept and decodes, and nothing dereferences a missing job.
        {
          const std::wstring racing = dir + L"\\racing.mp4";
          videorec::Recorder rec;
          std::string reason;
          videorec::holdFirstWrite(true);
          EXPECT(rec.start(racing, device.Get(), 3840, 1080, true, &reason));
          EXPECT(rec.write({device.Get(), context.Get(), page.Get(), 1000.0}, &reason));
          for (const auto began = std::chrono::steady_clock::now(); !videorec::firstWriteHeld() && std::chrono::steady_clock::now() - began < std::chrono::seconds(20);) {
            if (rec.takeFrameRequest()) rec.write({device.Get(), context.Get(), page.Get(), 1000.0}, &reason);
            std::this_thread::sleep_for(std::chrono::milliseconds(5));
          }
          EXPECT(videorec::firstWriteHeld());
          videorec::failNextFirstFrames(1);
          EXPECT(rec.write({device.Get(), context.Get(), page.Get(), 1100.0}, &reason));
          videorec::holdFirstWrite(false);
          for (const auto began = std::chrono::steady_clock::now(); !rec.proven() && std::chrono::steady_clock::now() - began < std::chrono::seconds(20);) std::this_thread::sleep_for(std::chrono::milliseconds(5));
          videorec::failNextFirstFrames(0);
          EXPECT(rec.proven() && !rec.mode().paired);
          const videorec::Result raced = rec.stop(2100.0);
          EXPECT(raced.ok && raced.recorded && raced.frames >= 1);
          Decoded kept;
          EXPECT(decodeAll(racing, false, &kept) && kept.w == 3840 && !kept.stamps.empty() && isColour(kept.top.front(), 255, 0, 0));
        }

        // Intent: review finding stop-native-frame-admission. Frames the app keeps offering after Stop latched are not admitted:
        // the clip ends at the stop time and the close completes while the page keeps repainting.
        {
          const std::wstring latched = dir + L"\\latched.mp4";
          videorec::Recorder rec;
          std::string reason;
          videorec::holdFirstWrite(true);
          EXPECT(rec.start(latched, device.Get(), 3840, 1080, true, &reason));
          for (const auto began = std::chrono::steady_clock::now(); !videorec::firstWriteHeld() && std::chrono::steady_clock::now() - began < std::chrono::seconds(20);) {
            if (rec.takeFrameRequest()) rec.write({device.Get(), context.Get(), page.Get(), 1000.0}, &reason);
            std::this_thread::sleep_for(std::chrono::milliseconds(5));
          }
          EXPECT(videorec::firstWriteHeld());
          rec.requestStop(1100.0);
          // The writer is busy with the first picture while the page keeps repainting; none of these is admitted.
          for (int i = 0; i < 10; i++) EXPECT(rec.write({device.Get(), context.Get(), page.Get(), 1200.0 + i * 40.0}, &reason));
          videorec::holdFirstWrite(false);
          videorec::Result ended;
          for (const auto began = std::chrono::steady_clock::now(); !rec.poll(&ended) && std::chrono::steady_clock::now() - began < std::chrono::seconds(20);) std::this_thread::sleep_for(std::chrono::milliseconds(5));
          EXPECT(ended.ok && ended.recorded && ended.frames <= 2);
        }


        auto small = makeTestPage(device.Get(), context.Get(), 1280, 360);
        EXPECT(small != nullptr);
        if (small) {
          const std::wstring quick = dir + L"\\quick.mp4";
          const StillOutcome q = recordStill(device.Get(), context.Get(), small.Get(), 1280, 360, false, quick, 0, 0.0);
          EXPECT(q.proven && q.result.ok && q.result.recorded && q.result.frames == 1);
          Decoded quickDecoded;
          EXPECT(decodeAll(quick, false, &quickDecoded) && quickDecoded.w == 1280 && quickDecoded.stamps.size() >= 1 && isColour(quickDecoded.top.front(), 255, 0, 0));
        }
      }
    }
  }
  MFShutdown();
  std::filesystem::remove_all(dir);
}

int main(int argc, char** argv) {
  if (argc == 2 && std::string(argv[1]) == "args") {
    testArgs();
    std::printf("%s (%d failures)\n", g_failures ? "FAILED" : "argument tests passed", g_failures);
    return g_failures ? 1 : 0;
  }
  if (argc == 2 && std::string(argv[1]) == "frame-governor") {
    g_failures += testFrameGovernors();
    testFrameGovernorSwitch();
    std::printf("%s (%d failures)\n", g_failures ? "FAILED" : "frame governor tests passed", g_failures);
    return g_failures ? 1 : 0;
  }
  if (argc == 2 && std::string(argv[1]) == "hand-timeline") {
    testHandTimeline();
    testHandTimelineFiles();
    testPluginCatalog();
    return g_failures ? 1 : 0;
  }
  testSharedDataFolder();
  testHandTimeline();
  testHandTimelineFiles();
  g_failures += testRecordedInputAuthority();
  g_failures += testRecordedInputLane();
  g_failures += testRecordedMouse();
  testDebugValidation();
  testDebugRetentionAndWatch();
  testDebugCoreTopics();
  testDebugInputInUse();
  testDebugChannelLoopback();
  pageChannelTests();
  testMachineTopic();
  testDistinctVolumes();
  testLocalDrives();
  testGpuCounters();
  testSystemRecord();
  testHandProfiles();
  testShellPolicy();
  testPluginAbi();
  testPageFrameTurn();
  testRealHostPageFrames();
  testChannelV2();
  testDisplayDelay();
  testRecordReplay();
  testVideoRecorder();
  testPluginCatalog();
  testHostConfig();
  testMonitorPlacement();
  testProviderFailures();
  testStatusReport();
  testWebSocket();
  testArgs();
  g_failures += testFrameGovernors();
  testFrameGovernorSwitch();
  testFaviconPixels();
  testResolveAppPath();
  // Offline acceptance and the live GPU recording are reported apart: a machine that could not make the live recording is
  // never reported as having passed it. Only a lane that has no GPU by design (--offline-only) may end 0 without it.
  const bool offlineOnly = [&] { for (int i = 1; i < argc; i++) if (std::string(argv[i]) == "--offline-only") return true; return false; }();
  std::printf("offline acceptance: %s (%d failures)\n", g_failures ? "FAILED" : "passed", g_failures);
  std::printf("live GPU recording: %s\n", g_liveNotProven ? "NOT PROVEN on this machine" : "proven");
  if (g_failures) return 1;
  if (g_liveNotProven && !offlineOnly) { std::printf("not green: the live recording was not proven here (pass --offline-only on a lane without a GPU)\n"); return 3; }
  std::printf("all host tests passed\n");
  return 0;
}
