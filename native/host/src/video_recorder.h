#pragma once
// Records the page texture as one silent H.264 stream in a fragmented MP4 (Media Foundation). Every fragment is complete
// on disk when it is written, so a file cut short by a crash or a full disk still plays up to its last fragment. A
// stereo page keeps both eyes side by side in the same frame, so the eyes share one timeline and cannot drift apart.
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace videorec {

constexpr int kFps = 30;
// H.264 level 5.1 tops out at 4096 x 2304; a page larger than the encoder takes is refused, not silently scaled.
constexpr int kMaxWidth = 4096, kMaxHeight = 2304;

struct Size { int width = 0, height = 0; };

// The encoded size of a page: width and height rounded down to what H.264 4:2:0 takes. A stereo frame is a multiple of 4
// wide, so each eye is a whole number of 2-pixel chroma units and an eye can be shown by cropping alone.
Size fitSize(int pageWidth, int pageHeight, bool stereo);
// Empty when a page of this size can be recorded; otherwise why not, in words for the person.
std::string admit(int pageWidth, int pageHeight, bool stereo);
// Bits per second for a size at kFps: about 0.15 bit per pixel, between 2 and 40 Mb/s.
int bitrateFor(int width, int height);

struct Result {
  bool ok = false;
  std::string reason;
  uint64_t frames = 0;
  double durationMs = 0;
  int width = 0, height = 0;
};

class Recorder {
 public:
  Recorder();
  ~Recorder();
  // Opens `path` for a page of this size. False with a reason when the size is not admitted or no H.264 encoder takes it.
  bool start(const std::wstring& path, int pageWidth, int pageHeight, bool stereo, std::string* reason);
  bool active() const;
  // One BGRA (or, with `bgra` false, RGBA) page frame at `timeMs` on the host clock. Frames closer than one frame period to
  // the last written one are dropped. False with a reason when the page changed size or the writer failed: stop() next.
  bool write(const uint8_t* pixels, int pitch, int width, int height, bool bgra, double timeMs, std::string* reason);
  // Keeps every frame written, however close to the last: an export re-encodes a recorded clip and must not thin it.
  void keepEveryFrame();
  // Waits until every queued frame reached the encoder. For tests that must not drop frames; a recording never waits.
  void drain();
  // Repeats the newest frame at `timeMs` so a still page records as long as it was watched, then closes the file.
  Result stop(double timeMs);
  Size size() const;
  int bitrate() const;

 struct State;

 private:
  std::unique_ptr<State> s_;
};

// Re-encodes one eye of a recorded side-by-side clip as a mono clip at `output`, so the file holds no coded pixels of the
// other eye. False with a reason in words for the person; a partial output file is deleted.
bool exportEye(const std::wstring& input, const std::wstring& output, bool rightEye, std::string* reason);

}  // namespace videorec
