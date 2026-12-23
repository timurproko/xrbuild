/* A plugin for host tests, written in C and built with the DLL CRT (/MD) while the host uses the
 * static one (/MT): it proves the ABI needs neither a shared CRT nor C++.
 * Built several times with TP_ROLE / TP_NAME / TP_ABI_MAJOR. Behaviour comes from its config:
 *   "failCreate":true  create returns NULL     "failStart":true  start (open, for a display) fails
 * An input publishes one status and one frame with one hand (id 7) from start(); a platform sends
 * CONFIGURE {"k":"v"} from start(); a display reports 640x360 per eye, side by side, switchable. */
#define XRB_PLUGIN_BUILD
#include "xrb_plugin.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <windows.h>

#ifndef TP_ABI_MAJOR
#define TP_ABI_MAJOR XRB_ABI_MAJOR
#endif

typedef struct TestPlugin {
  const XrbHost* host;
  int fail_start;
  int stereo;
  int empty, malformed, hang_start, hang_stop, hang_destroy, test_hold;
  int invalid_confidence, sporadic, mixed, nan_joint, stall, stall_recover, alternate_blocks, test_timeline;
  int move_eyes; /* "moveEyes": a display reports eye poses that change every poll, for freshness checks */
  int infer_ms, slow_for_ms; /* "inferMs": each result takes this long; "slowForMs": only for the first so many ms */
  int page_frames; /* "pageFrames":true: the input sets page_frame_done and logs each call (ABI 1.4) */
  volatile LONG page_live;
  unsigned page_last;
  double started_ms;
  volatile LONG running;
  HANDLE thread;
} TestPlugin;

XRB_EXPORT int32_t XRB_CALL app_plugin_query(XrbPluginInfo* info) {
  info->abi_major = TP_ABI_MAJOR;
  info->abi_minor = XRB_ABI_MINOR;
  info->role = TP_ROLE;
  strncpy(info->name, TP_NAME, sizeof(info->name) - 1);
  strncpy(info->version, "0.0.1", sizeof(info->version) - 1);
  strncpy(info->description, "host test plugin", sizeof(info->description) - 1);
  return 0;
}

static TestPlugin* make(const XrbHost* host, const char* config) {
  if (config && strstr(config, "\"failCreate\":true")) {
    host->log(host->ctx, XRB_LOG_ERROR, "test plugin: create failed on request");
    return NULL;
  }
  TestPlugin* p = (TestPlugin*)calloc(1, sizeof(TestPlugin));
  p->host = host;
  p->fail_start = config && strstr(config, "\"failStart\":true") != NULL;
  p->empty = config && strstr(config, "\"empty\":true") != NULL;
  p->malformed = config && strstr(config, "\"malformed\":true") != NULL;
  p->hang_start = config && strstr(config, "\"hangStart\":true") != NULL;
  p->hang_stop = config && strstr(config, "\"hangStop\":true") != NULL;
  p->hang_destroy = config && strstr(config, "\"hangDestroy\":true") != NULL;
  p->test_hold = config && strstr(config, "\"testHold\":true") != NULL;
  p->page_frames = config && strstr(config, "\"pageFrames\":true") != NULL;
  p->test_timeline = config && strstr(config, "\"testTimeline\":true") != NULL;
  p->invalid_confidence = config && strstr(config, "\"invalidConfidence\":true") != NULL;
  p->nan_joint = config && strstr(config, "\"nanJoint\":true") != NULL;
  p->sporadic = config && strstr(config, "\"sporadic\":true") != NULL;
  p->mixed = config && strstr(config, "\"mixed\":true") != NULL;
  p->stall = config && strstr(config, "\"stall\":true") != NULL;
  p->stall_recover = config && strstr(config, "\"stallRecover\":true") != NULL;
  p->alternate_blocks = config && strstr(config, "\"alternateBlocks\":true") != NULL;
  { const char* at = config ? strstr(config, "\"inferMs\":") : NULL; if (at) p->infer_ms = atoi(at + 10); }
  { const char* at = config ? strstr(config, "\"slowForMs\":") : NULL; if (at) p->slow_for_ms = atoi(at + 12); }
  p->move_eyes = config && strstr(config, "\"moveEyes\":true") != NULL;
  return p;
}

static const char* XRB_CALL last_error(void* self) { return ((TestPlugin*)self)->fail_start ? "test failure on request" : ""; }
static void XRB_CALL stop(void* self) {
  TestPlugin* p = (TestPlugin*)self;
  if (p->hang_stop) Sleep(INFINITE);
  InterlockedExchange(&p->page_live, 0);
  InterlockedExchange(&p->running, 0);
  if (p->thread) { WaitForSingleObject(p->thread, INFINITE); CloseHandle(p->thread); p->thread = NULL; }
}
static void XRB_CALL destroy(void* self) { if (((TestPlugin*)self)->hang_destroy) Sleep(INFINITE); stop(self); free(self); }

#if TP_ROLE == XRB_ROLE_INPUT
/* Two synthetic camera arrivals share a local frame number, not a camera identity.
 * This test DLL has no camera, image generation or dependency on device libraries. */
static void publish_fixture(TestPlugin* p, const XrbHandFrame* frame, uint32_t id) {
  const XrbHost* h = p->host;
  if (!p->test_timeline || h->size < offsetof(XrbHost, hand_timing_v1) + sizeof(h->hand_timing_v1) ||
      !h->hand_timing_active || !h->hand_timing_v1 || !h->hand_timing_active(h->ctx)) {
    h->publish_hands(h->ctx, frame);
    return;
  }
  XrbTimedHandFrame timed = {*frame, id};
  timed.frame.size = sizeof(timed);
  for (uint32_t camera = 0; camera < 2; ++camera) {
    XrbHandTimingV1 arrival = {sizeof(XrbHandTimingV1), XRB_HAND_TIMING_CAMERA, camera, id, 0, frame->capture_time_ms - (1 - camera) * 0.5, 0};
    XrbHandTimingV1 member = {sizeof(XrbHandTimingV1), XRB_HAND_TIMING_MEMBER, camera, id, id, frame->capture_time_ms, 0};
    h->hand_timing_v1(h->ctx, &arrival);
    h->hand_timing_v1(h->ctx, &member);
  }
  XrbHandTimingV1 span = {sizeof(XrbHandTimingV1), XRB_HAND_TIMING_INFERENCE, 0, 0, id, frame->capture_time_ms, h->now_ms(h->ctx)};
  h->hand_timing_v1(h->ctx, &span);
  h->publish_hands(h->ctx, &timed.frame);
}

/* Explicit test-only continuous SDK gesture fixture, never a product source or automatic fallback. */
static DWORD WINAPI input_hold(void* self) {
  TestPlugin* p = (TestPlugin*)self;
  unsigned tick = 0;
  p->started_ms = p->host->now_ms(p->host->ctx);
  while (InterlockedCompareExchange(&p->running, 1, 1)) {
    XrbHand hands[2]; XrbHandFrame frame; int h, k;
    memset(hands, 0, sizeof(hands)); memset(&frame, 0, sizeof(frame));
    for (h = 0; h < 2; h++) {
      const float x = h ? .01f * sinf((float)tick * .05f) : 0.f; /* both hands at the viewer's centre object */
      hands[h].id = 7 + h; hands[h].handedness = (int8_t)h; hands[h].flags = XRB_HAND_GRABBING;
      for (k = 0; k < XRB_NUM_KEYPOINTS; k++) { hands[h].keypoints[k * 4] = x; hands[h].keypoints[k * 4 + 1] = 0.f; hands[h].keypoints[k * 4 + 2] = 0.f; hands[h].keypoints[k * 4 + 3] = .9f; }
    }
    frame.size = sizeof(frame); frame.capabilities = XRB_CAP_GRAB; frame.capture_time_ms = p->host->now_ms(p->host->ctx); frame.tracking_hz = 60;
    const int slow = p->infer_ms > 0 && (!p->slow_for_ms || frame.capture_time_ms - p->started_ms < p->slow_for_ms);
    if (slow) Sleep((DWORD)p->infer_ms); /* the inference span runs from capture_time_ms to publication */
    if (!p->sporadic || (p->alternate_blocks ? tick % 20 < 10 : tick % 3 == 0)) for (h = 0; h < (p->mixed ? 1 : 2); h++) {
      if (p->invalid_confidence) hands[h].keypoints[8 * 4 + 3] = 2.f;
      if (p->nan_joint) hands[h].keypoints[8 * 4] = NAN;
    }
    frame.count = p->malformed ? 256 : p->empty ? 0 : 2; frame.hands = p->empty ? NULL : hands;
    if (!(p->stall && tick >= 90) && !(p->stall_recover && tick >= 90 && tick < 150)) publish_fixture(p, &frame, tick + 1);
    tick++; Sleep(slow ? 1 : 16);
  }
  return 0;
}
/* Real-host check of page_frame_done: every call is logged, so a host run's log shows the ids, statuses and delay
 * (done minus submitted) the real presenter produced, and an out-of-order id or a call after stop() is an error line. */
static void XRB_CALL page_frame_done(void* self, const XrbPageFrameDoneV1* e) {
  TestPlugin* p = (TestPlugin*)self;
  char text[160];
  if (!p->page_live) { p->host->log(p->host->ctx, XRB_LOG_ERROR, "page_frame_done after stop"); return; }
  if (e->size < sizeof(XrbPageFrameDoneV1) || e->frame_id != p->page_last + 1) {
    snprintf(text, sizeof(text), "page_frame_done out of order: %u after %u", e->frame_id, p->page_last);
    p->host->log(p->host->ctx, XRB_LOG_ERROR, text);
  }
  p->page_last = e->frame_id;
  snprintf(text, sizeof(text), "page frame %u status %u delay %.2f ms after hand pass %u", e->frame_id, e->status, e->done_ms - e->submitted_ms,
           e->size >= offsetof(XrbPageFrameDoneV1, after_hand_pass) + sizeof(e->after_hand_pass) ? e->after_hand_pass : 0u);
  p->host->log(p->host->ctx, XRB_LOG_INFO, text);
}
static int32_t XRB_CALL input_start(void* self) {
  TestPlugin* p = (TestPlugin*)self;
  if (p->hang_start) Sleep(INFINITE);
  if (p->fail_start) return 1;
  InterlockedExchange(&p->page_live, 1);
  if (p->test_hold || p->test_timeline || p->malformed || p->invalid_confidence || p->nan_joint) { InterlockedExchange(&p->running, 1); p->thread = CreateThread(NULL, 0, input_hold, p, 0, NULL); return p->thread ? 0 : 1; }
  XrbHand hand;
  XrbHandFrame frame;
  memset(&hand, 0, sizeof(hand));
  hand.id = 7;
  hand.handedness = 1;
  hand.keypoints[0] = 0.1f;
  memset(&frame, 0, sizeof(frame));
  frame.size = sizeof(frame);
  frame.capabilities = XRB_CAP_PINCH;
  frame.capture_time_ms = p->host->now_ms(p->host->ctx);
  frame.tracking_hz = 60.0f;
  frame.count = p->malformed ? 256 : p->empty ? 0 : 1;
  frame.hands = p->empty ? NULL : &hand;
  p->host->set_input_status(p->host->ctx, XRB_INPUT_RUNNING, 60.0f, "test running");
  p->host->publish_hands(p->host->ctx, &frame);
  if (p->malformed) { p->host->publish_hands(p->host->ctx, &frame); p->host->publish_hands(p->host->ctx, &frame); }
  return 0;
}
static const XrbInputApi kInput = {sizeof(XrbInputApi), last_error, input_start, stop, destroy};
static const XrbInputApi kInputTurn = {sizeof(XrbInputApi), last_error, input_start, stop, destroy, page_frame_done};
XRB_EXPORT void* XRB_CALL app_input_create(const XrbHost* host, const char* config, const XrbInputApi** api) {
  TestPlugin* p = make(host, config);
  *api = p && p->page_frames ? &kInputTurn : &kInput;
  return p;
}
#endif

#if TP_ROLE == XRB_ROLE_DISPLAY
static int32_t XRB_CALL display_open(void* self, XrbDisplayInfo* info) {
  TestPlugin* p = (TestPlugin*)self;
  if (p->fail_start) return 1;
  info->width_m = 0.6f;
  info->height_m = 0.34f;
  info->eye_width = 640;
  info->eye_height = 360;
  info->layout = XRB_LAYOUT_SBS;
  info->can_stereo = 1;
  info->can_switch = 1;
  info->presentation = XRB_PRESENT_WINDOW;
  return 0;
}
static int32_t XRB_CALL display_start(void* self, int32_t stereo, XrbDisplayInfo* info) {
  (void)info;
  ((TestPlugin*)self)->stereo = stereo;
  return 0;
}
static void XRB_CALL display_poll(void* self, XrbEyes* eyes) {
  TestPlugin* p = (TestPlugin*)self;
  /* A moving pose is a known-fresh one: the offset is the host clock in millimetres, wrapped. */
  const float moved = p->move_eyes ? (float)((long long)p->host->now_ms(p->host->ctx) % 1000) * 0.00001f : 0.0f;
  eyes->left[0] = -0.03f + moved;
  eyes->right[0] = 0.03f + moved;
  eyes->left[2] = eyes->right[2] = 0.5f;
  eyes->stale = 0;
}
static int32_t XRB_CALL display_set_stereo(void* self, int32_t on) {
  ((TestPlugin*)self)->stereo = on;
  return 0;
}
static uint32_t XRB_CALL display_begin_exit(void* self) { (void)self; return 3; }
static uint32_t XRB_CALL display_end(void* self) { (void)self; return 0; }
static const XrbDisplayApi kDisplay = {sizeof(XrbDisplayApi), last_error, display_open, display_start, display_poll,
                                       display_set_stereo, display_begin_exit, display_end, destroy};
XRB_EXPORT void* XRB_CALL app_display_create(const XrbHost* host, const char* config, const XrbDisplayApi** api) {
  *api = &kDisplay;
  return make(host, config);
}
#endif

#if TP_ROLE == XRB_ROLE_PLATFORM
static int32_t XRB_CALL platform_start(void* self) {
  TestPlugin* p = (TestPlugin*)self;
  if (p->fail_start) return 1;
  p->host->lifecycle(p->host->ctx, XRB_LIFECYCLE_CONFIGURE, "{\"k\":\"v\"}");
  return 0;
}
static const XrbPlatformApi kPlatform = {sizeof(XrbPlatformApi), last_error, platform_start, stop, destroy};
XRB_EXPORT void* XRB_CALL app_platform_create(const XrbHost* host, const char* config, const XrbPlatformApi** api) {
  *api = &kPlatform;
  return make(host, config);
}
#endif
