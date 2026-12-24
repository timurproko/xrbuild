#pragma once
// When the main loop presents with the launch option --present-next-refresh=on: the swap chain is waitable and the loop never
// blocks inside Present. A picture goes out (sync interval 0, so it replaces one still queued) as soon as a new page paint has
// been copied and the swap chain has a free slot; with no new paint the last picture goes out once the slot has been free for
// one refresh, so the display still gets a Present per refresh at the latest. Every Present takes a slot signal, the first
// pass and a window that takes no frames included: a Present without one leaves a picture queued ahead of the next. CEF- and device-free: the loop feeds it the slot signal and the paint count.
// All times are on the host's monotonic millisecond clock.
#include <algorithm>
#include <cstdint>

namespace presentgate {

// A window the display never takes frames from (hidden or minimized) gets a Present this long after the last one.
inline constexpr double kForceMs = 100;
// The loop looks at CEF at least this often, whatever CEF asked for.
inline constexpr double kMaxIdleMs = 30;

class Gate {
 public:
  explicit Gate(double refreshMs) : refreshMs_((std::clamp)(refreshMs, 4.0, 40.0)) {}

  // The frame-latency handle signaled: the swap chain takes one more picture.
  void slotOpened(double now) {
    if (slot_) return;
    slot_ = true;
    slotSince_ = now;
  }
  // Total page paints copied so far; a rise since the last Present is a picture not yet shown.
  void paints(long long total) { fresh_ = fresh_ || total != seen_; seen_ = total; }
  bool slotFree() const { return slot_; }

  // Run the frame pass now: the slot is free and a new picture waits, or no new one came for a whole refresh, or a window
  // the display takes no frames from has gone kForceMs without a pass. Only mayPresent() says whether it may Present.
  bool due(double now) const {
    if (now - lastPass_ >= kForceMs) return true;
    return slot_ && (fresh_ || now - slotSince_ >= refreshMs_);
  }
  // A Present needs a slot signal; a forced pass without one does its other work and presents nothing.
  bool mayPresent() const { return slot_; }
  void presented(double now) {
    slot_ = false;
    fresh_ = false;
    lastPass_ = now;
  }
  // A pass that did not present (forced, no slot): the next force is kForceMs from now.
  void passedWithoutPresent(double now) { lastPass_ = now; }

  // How long the loop may sleep before it must look again, for the Present it owes (CEF work wakes it earlier).
  double waitMs(double now) const {
    double ms = (std::max)(0.0, lastPass_ + kForceMs - now);
    if (slot_ && !fresh_) ms = (std::min)(ms, (std::max)(0.0, slotSince_ + refreshMs_ - now));
    return (std::min)(ms, kMaxIdleMs);
  }

 private:
  double refreshMs_;
  bool slot_ = false, fresh_ = false;
  double slotSince_ = 0, lastPass_ = 0;
  long long seen_ = 0;
};

}  // namespace presentgate
