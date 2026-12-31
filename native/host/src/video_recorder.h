#pragma once
// Records the page texture as one silent H.264 stream in a fragmented MP4 (Media Foundation). The live path never reads
// pixels back: the page texture is converted to NV12 on the GPU, one hardware encoder takes the surfaces, and a worker
// thread owns COM, Media Foundation and the writer. Every fragment is complete on disk when it is written, so a file cut
// short by a crash or a full disk still plays up to its last fragment. A stereo page keeps both eyes side by side in
// the same frame, so the eyes share one timeline and cannot drift apart.
#include <chrono>
#include <cstdint>
#include <optional>
#include <memory>
#include <string>
#include <vector>

struct ID3D11Device;
struct ID3D11DeviceContext;
struct ID3D11Texture2D;

namespace videorec {

constexpr int kFps = 30;
// H.264 level 5.1 tops out at 4096 x 2304.
constexpr int kMaxWidth = 4096, kMaxHeight = 2304;
// The one step-down for a stereo page: each eye scaled into 1280 x 720, both eyes in one 2560 x 720 frame.
constexpr int kPresetEyeWidth = 1280, kPresetEyeHeight = 720;

struct Size {
  int width = 0, height = 0;
  bool operator==(const Size& other) const { return width == other.width && height == other.height; }
};

// The encoded size of a page at its own resolution: width and height rounded down to what H.264 4:2:0 takes. A stereo
// frame is a multiple of 4 wide, so each eye is a whole number of 2-pixel chroma units.
Size fitSize(int pageWidth, int pageHeight, bool stereo);
// The sizes to try in order: the page's own, then, for a stereo page that is larger than the preset or than the encoder
// takes, the paired preset. Empty when the page is too small to record.
std::vector<Size> candidateSizes(int pageWidth, int pageHeight, bool stereo);
// Empty when some candidate size exists; otherwise why not, in words for the person.
std::string admit(int pageWidth, int pageHeight, bool stereo);
// Bits per second for a size at kFps: about 0.15 bit per pixel, between 2 and 40 Mb/s.
int bitrateFor(int width, int height);

struct Result {
  bool ok = false;
  bool pending = false;  // the worker had not finished in time and still owns the clip
  std::string reason;
  uint64_t frames = 0, dropped = 0;
  double durationMs = 0;
  int width = 0, height = 0;
};

// One page frame handed to write(), on the thread that owns the device context.
struct Tap { ID3D11Device* device; ID3D11DeviceContext* context; ID3D11Texture2D* page; double timeMs; };

// What the worker reports once it has opened an encoder, read with Recorder::poll on the app loop.
struct Event {
  enum Kind { None, Started, Refused, Stopped } kind = None;
  Result result;  // for Stopped
  std::string reason;
};

// The size and bitrate a recording uses, and whether it is the 1280 x 720 per eye step-down rather than the page's own size.
struct Mode {
  Size size;
  int bitrate = 0;
  bool paired = false;
};

class Recorder {
 public:
  Recorder();
  ~Recorder();
  // Reserves nothing and blocks on nothing: checks the page against the encoder's limits and hands the rest to the worker,
  // which opens a hardware encoder and creates `path` (never replacing a file that exists). The first page frame decides
  // the size: one that cannot be converted or encoded is deleted and the paired size is tried.
  // False with a reason when the page cannot be recorded at all.
  bool start(const std::wstring& path, ID3D11Device* device, int pageWidth, int pageHeight, bool stereo, std::string* reason);
  // Once per outcome: Started when the clip is open and frames are wanted, Refused when no size took a first frame (no file is
  // left behind), Stopped once a requested stop has finished or ran out of time. App loop; never waits.
  bool poll(Event* event);
  // True once the encoder accepted a real page frame converted on the GPU: only then is a start worth reporting as done.
  bool proven() const;
  // The size and bitrate in use now, which differ from the Started event once the first size failed its first frame.
  Mode mode() const;
  // True once after the worker opened a new size: the app loop submits the page again so a quiet page gets its first frame.
  bool takeFrameRequest();
  // True once the worker has released its writer (or none ever ran).
  bool finished() const;
  // The destructor then does not wait for the worker; used by a caller that already spent one shared deadline.
  void abandon();
  // Converts the page on the GPU into an encoder surface and queues it; frames closer than one frame period to the last
  // queued one, and frames that find every surface busy, are dropped and counted. False with a reason when the page changed
  // size or the writer failed: requestStop next. Render thread.
  bool write(const Tap& tap, std::string* reason);
  // Asks the worker to hold the newest picture to `timeMs` (so a still page records as long as it was watched) and close
  // the file; poll() reports Stopped. Past 15 s the result says the worker is still finishing and keeps owning the clip.
  void requestStop(double timeMs);
  // Stops without a result and without waiting; the destructor then waits a bounded time. For a clip the person never saw.
  void cancel();
  // requestStop and wait for Stopped, for tests and exit paths.
  Result stop(double timeMs);

  struct Core;

 private:
  std::shared_ptr<Core> core_;
  struct Gpu;
  std::unique_ptr<Gpu> gpu_;
  double queuedMs_ = -1;
  bool abandoned_ = false;
  std::optional<std::chrono::steady_clock::time_point> stopAsked_;
};

// Writes decoded BGRA pictures as one mono H.264 clip in a fragmented MP4. Offline use, such as exporting one eye of a
// saved clip: encoders may be software, and write() waits for the encoder, so nothing is dropped.
class BgraWriter {
 public:
  BgraWriter();
  ~BgraWriter();
  // Fails when `path` exists. Needs COM and Media Foundation started by the caller.
  bool open(const std::wstring& path, int width, int height, std::string* reason);
  bool write(const uint8_t* bgra, int64_t time100ns, int64_t duration100ns, std::string* reason);
  bool finish(std::string* reason);
  struct Impl;

 private:
  bool openInner(const std::wstring& path, int width, int height, std::string* reason);
  std::unique_ptr<Impl> impl_;
};

// Re-encodes one eye of a recorded side-by-side clip as a mono clip at `output`, so the file holds no coded pixels of the
// other eye. Decoding and encoding are on the CPU: the no-readback rule covers live capture, not a finished file. False with
// a reason in words for the person after `timeoutMs`, or when a picture cannot be read exactly; a partial output is deleted.
bool exportEye(const std::wstring& input, const std::wstring& output, bool rightEye, std::string* reason, int timeoutMs = 240000);

}  // namespace videorec
