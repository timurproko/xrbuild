#pragma once
// Records the page texture as one silent video in a fragmented MP4 (FFmpeg). The live path never reads pixels back: the
// presenter's own D3D11 device is wrapped in an FFmpeg D3D11VA device, the GPU video processor converts the page texture into
// an NV12 frame of that device, and a hardware encoder takes the frame (NVENC, AMF, or the Windows encoder when
// the adapter is none of those; Intel records nothing until Quick Sync is verified). A worker thread owns the encoder and the muxer. Every 1 s fragment is complete on disk when it
// is written, so a file cut short by a crash or a full disk still plays up to its last fragment. A stereo page is recorded as its left eye only, cut
// from the page before encoding, so the file is the size of one eye and holds one picture.
#include <chrono>
#include <cstdint>
#include <memory>
#include <optional>
#include <string>
#include <vector>

struct ID3D11Device;
struct ID3D11DeviceContext;
struct ID3D11Texture2D;

namespace videorec {

constexpr int kFps = 30;

struct Size {
  int width = 0, height = 0;
  bool operator==(const Size& other) const { return width == other.width && height == other.height; }
};

// Formats a person can pick, in the order the setting lists them: "h264", "hevc", "av1".
const std::vector<std::string>& allFormats();
// The largest coded size one frame of `format` may have; a larger page is scaled into it once.
Size limitFor(const std::string& format);
// The coded size of a page: the size of its picture (the whole page, or its left half when stereo) rounded down to what 4:2:0
// takes, scaled once into limitFor(format) when it is larger. Empty when the page is too small.
Size codedSize(int pageWidth, int pageHeight, bool stereo, const std::string& format);
// Bits per second for a size: 0.15, 0.10 and 0.08 bit per pixel at kFps for H.264, HEVC and AV1, between 2 and 40 Mb/s.
int bitrateFor(int width, int height, const std::string& format);
// Empty when FFmpeg's libraries are beside the host; otherwise why Video is off, in words for the person.
std::string unavailable();
// Why Video is off on the GPU that renders the page: unavailable(), or the refusal of a vendor this release does not record on (Intel). Empty when it can.
std::string unavailableOn(ID3D11Device* device);
// The refusal of a GPU vendor (PCI id) this release does not record on, or empty; unavailableOn applies it to the rendering device.
std::string refusalFor(unsigned vendor);
// How many times makeFrames has been entered in this process, probes included; a test reads it to show a refusal came before any.
int frameSetups();
// The version of the encoder libraries in use, kept with a probe so a changed library is probed again; empty when they are missing.
std::string identity();
// Tests: makes the next clip's worker fail once at a step: 1 a frame's GPU conversion, 2 a quiet-page rewrite, 3 the file's close.
void injectFailure(int kind);
// Tests: while on, no GPU conversion reads as finished; encodeCalls() counts the pictures given to an encoder so far.
void stallFence(bool on);
int encodeCalls();
struct Offered { std::string format, encoder; };
// The formats a hardware encoder on this device opens, each opened once, with the encoder that opened it. Needs the libraries (unavailable() empty).
std::vector<Offered> probeFormats(ID3D11Device* device);

struct Result {
  bool ok = false;
  bool recorded = false;  // the encoder accepted a first real page frame; otherwise nothing of the clip is left on disk
  std::string reason;
  uint64_t frames = 0, dropped = 0;
  double durationMs = 0;
  int width = 0, height = 0;
};

// One page frame handed to write(), on the thread that owns the device context.
struct Tap { ID3D11Device* device; ID3D11DeviceContext* context; ID3D11Texture2D* page; double timeMs; };

struct Mode {
  Size size;
  int bitrate = 0;
};

class Recorder {
 public:
  Recorder();
  ~Recorder();
  // Checks the page against the encoder's limits and hands the rest to the worker, which opens the hardware encoder for `format`
  // and creates `path` (never replacing a file that exists). Blocks on nothing. False with a reason when the page cannot be
  // recorded at all, or when no encoder on this GPU opens the format. A non-empty `fileId` ("<volume serial>:<file index>") must be the
  // identity of the file opened at `path`, else nothing is written or deleted; the app host never starts without one.
  bool start(const std::wstring& path, ID3D11Device* device, int pageWidth, int pageHeight, bool stereo, const std::string& format, std::string* reason, const std::string& fileId = "");
  // The clip's one terminal outcome, reported once and only after the worker has released its file. App loop; never waits.
  bool poll(Result* result);
  // True once the encoder accepted a real page frame: only then is a start worth reporting as done.
  bool proven() const;
  // The size and bitrate in use.
  Mode mode() const;
  // True once, when the encoder is open: the app loop submits the page again so a quiet page, which never repaints, gets its first frame.
  bool takeFrameRequest();
  // Tests: keeps the worker from taking queued frames, and names the GPU completion marker each queued frame waits on.
  void holdWorker(bool on);
  std::vector<const void*> pendingMarkers() const;
  // The destructor then does not wait for the worker; used by a caller that already spent one shared deadline.
  void abandon();
  // Converts the page on the GPU into an encoder frame and queues it; frames closer than one frame period to the last queued one,
  // and frames that find the queue full, are dropped and counted. False with a reason when the page changed size or the writer
  // failed: requestStop next. Render thread.
  bool write(const Tap& tap, std::string* reason);
  // Asks the worker to hold the newest picture to `timeMs` (so a still page records as long as it was watched) and close the
  // file; poll() reports the outcome once the file is released, however long that takes.
  void requestStop(double timeMs);
  // Stops without a result and without waiting; the destructor then waits a bounded time.
  void cancel();
  // requestStop and wait up to `waitMs` for the outcome, for tests; a worker that overruns leaves ok false and the clip owned.
  Result stop(double timeMs, int waitMs = 20000);

  struct Core;

 private:
  std::shared_ptr<Core> core_;
  struct Gpu;
  std::unique_ptr<Gpu> gpu_;
  double queuedMs_ = -1;
  bool abandoned_ = false;
  bool stereoPage_ = false;  // the page is two eyes side by side, of which the recording holds the left
  std::optional<std::chrono::steady_clock::time_point> stopAsked_;
};

}  // namespace videorec
