#pragma once
// The delay from a page frame's copy to the vblank that first showed it, measured on every run and sent to the page as
// channel::kDisplay. The page adds its own share (hand sample to that copy) and scan-out to know how far ahead to predict
// hands and eye poses. No GPU query: DXGI frame statistics already say which Present a vblank showed.
#include <algorithm>
#include <array>
#include <cstdint>

namespace displaydelay {

constexpr size_t kWindow = 64;  // matched copies the median covers
constexpr size_t kCopies = 4;   // newest copy times per message, so a page that missed a message still has every copy
constexpr double kMaxPlausibleMs = 500;  // a longer copy-to-vblank delay is a clock or count mismatch
constexpr uint8_t kHostFrames = 1;       // Payload::flags: the host starts each page frame itself

// kDisplay payload (little endian): f32 copyToVblankMs (median; meaningful when samples > 0), u16 samples, u8 flags,
// u8 copies, f64 copyMs[kCopies] (host clock, newest first, `copies` of them valid).
#pragma pack(push, 1)
struct Payload {
  float copyToVblankMs;
  uint16_t samples;
  uint8_t flags;
  uint8_t copies;
  double copyMs[kCopies];
};
#pragma pack(pop)
static_assert(sizeof(Payload) == 40, "kDisplay payload must stay 40 bytes");

// Render thread only: copies, presents and frame statistics all happen there.
class Meter {
 public:
  // A page frame was copied into the page texture at `hostMs`.
  void copied(double hostMs) {
    newest_[next_++ % kCopies] = hostMs;
    copies_ = (std::min)(copies_ + 1, kCopies);
    pending_ = hostMs;
    hasPending_ = true;
  }
  // The page texture was presented and DXGI gave that Present `count`. Only the first Present after a copy shows it first.
  void presented(uint32_t count) {
    if (!hasPending_ || !count || count <= latest_) return;
    latest_ = count;
    entries_[count % entries_.size()] = {count, pending_};
    hasPending_ = false;
  }
  // DXGI's frame statistics: Present `count` was shown at the vblank at `syncMs` (host clock).
  void synced(uint32_t count, double syncMs) {
    auto& e = entries_[count % entries_.size()];
    if (!count || e.count != count) return;
    const double delay = syncMs - e.copyMs;
    e = {};
    if (delay < 0 || delay > kMaxPlausibleMs) return;
    delays_[delayNext_++ % kWindow] = delay;
    delayCount_ = (std::min)(delayCount_ + 1, kWindow);
  }
  // The statistics no longer follow the Present counts (a resize, a mode change): forget unmatched Presents.
  void disjoint() { entries_.fill({}); latest_ = 0; }

  Payload payload(bool hostFrames) const {
    Payload p{};
    p.samples = static_cast<uint16_t>(delayCount_);
    if (delayCount_) {
      std::array<double, kWindow> sorted{};
      std::copy_n(delays_.begin(), delayCount_, sorted.begin());
      std::sort(sorted.begin(), sorted.begin() + delayCount_);
      const size_t m = delayCount_ / 2;
      p.copyToVblankMs = static_cast<float>(delayCount_ % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2);
    }
    p.flags = hostFrames ? kHostFrames : 0;
    p.copies = static_cast<uint8_t>(copies_);
    for (size_t i = 0; i < copies_; i++) p.copyMs[i] = newest_[(next_ - 1 - i) % kCopies];
    return p;
  }

 private:
  struct Entry { uint32_t count = 0; double copyMs = 0; };
  std::array<Entry, 128> entries_{};
  uint32_t latest_ = 0;
  double pending_ = 0;
  bool hasPending_ = false;
  std::array<double, kCopies> newest_{};
  size_t next_ = 0, copies_ = 0;
  std::array<double, kWindow> delays_{};
  size_t delayNext_ = 0, delayCount_ = 0;
};

}  // namespace displaydelay
