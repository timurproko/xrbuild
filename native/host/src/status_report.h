#pragma once
// The page's performance report (page heartbeat) and the host's once-per-second status line
// for tools (--status=stdout, read by the control panel).
#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <vector>

// Decoded page heartbeat. Older pages send only fps (12-byte payload): the other values are
// then unknown (NaN, or 0 for the resolution).
struct PageReport {
  double fps = 0;
  double frameMs = 0;
  double latencyMs = 0;
  int eyeW = 0, eyeH = 0;
};

// Parses a complete kPageFrame message (header included). False if it is not one.
bool decodePageFrame(const uint8_t* data, size_t size, PageReport* out);
// Parses a complete kSetView message (header included): the page asks for 3D (true) or 2D (false).
bool decodeSetView(const uint8_t* data, size_t size, bool* stereo);
bool decodeSetCameras(const uint8_t* data, size_t size, bool* enabled);
// Parses a complete kSetProjection message: false Perspective, true Orthographic.
bool decodeSetProjection(const uint8_t* data, size_t size, bool* orthographic);
// Parses a complete kSetPause message: true holds the page's frame loop, false resumes it.
bool decodeSetPause(const uint8_t* data, size_t size, bool* paused);
// Parses a kSetAppliedPause / kAppliedPauseStatus message (type), at most 4096 bytes of JSON text; false otherwise.
bool decodeAppliedPause(const uint8_t* data, size_t size, uint8_t type, std::string* json);
// The legacy kPause value to publish for a kSetPause request, or -1 when the run's observer hook owns Pause
// (then the page's runtime hold must stay released: a second, unwitnessed hold is never created).
int legacyPauseValue(bool paused, bool hookOwnsPause);

struct HostStatus {
  double uptimeS = 0;
  bool session = false;         // the display has a switchable session: the view can switch between 3D and 2D
  bool stereo = false;          // the page is side by side and shown in 3D
  bool pageSeen = false;        // a heartbeat arrived
  PageReport page;
  double pageAgeMs = 0;         // since the last heartbeat
  double handsHz = 0;
  std::string handState;        // "off", "starting", "running", ...
  int handCount = 0;
  int clients = 0;
  int pageFpsCap = 0;           // the page's windowless frame-rate limit; 0 when not known
  std::optional<bool> frameGovernor;  // Present only when the managed host can receive live changes.
  std::string videoOff;  // Why the libraries video needs are missing; empty when they are present.
  std::optional<bool> videoCapture;  // Present when the managed host takes the panel's video start and stop commands.
  int frameGovernorMinFps = 0, frameGovernorTargetHz = 0, frameGovernorStepFps = 0;  // The governor's tuning, reported with frameGovernor.
  std::string governor;         // the frame-rate governor's line for the Debug Session card; empty: not reported
  std::string debugShortcut;    // the Debug overlay shortcut a managed host listens for and can change; empty: not reported
  std::vector<std::string> inUse;  // debugtopics::InputInUse::values(), for core.session only; "" = not reported yet
};

// One JSON object on a single line; unknown numbers are null.
std::string statusJson(const HostStatus& s);
