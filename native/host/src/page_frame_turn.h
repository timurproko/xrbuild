#pragma once
// Which page frames' GPU work is done, for the input plugins' page_frame_done callback (ABI 1.4). The presenter queues one
// frame per GPU copy and asks the GPU about the oldest one; this class owns the order and the time limit, so a stuck query
// ends in a TIMED_OUT report at the first poll after the limit. Polls come from the main loop, so a plugin still caps its own wait. CEF- and device-free: tests drive it with a stand-in probe.
#include <cstdint>
#include <deque>
#include <functional>

#include "xrb_plugin.h"

namespace pageturn {

// A frame still unfinished at the first poll this long after it was queued is reported TIMED_OUT.
inline constexpr double kTimeLimitMs = 100;
// Frames the host tracks at once. A newer frame beyond this reports the oldest as LOST.
inline constexpr size_t kCapacity = 16;

enum class Probe { pending, done, failed };

class Frames {
 public:
  using Deliver = std::function<void(const XrbPageFrameDoneV1&)>;
  explicit Frames(Deliver deliver) : deliver_(std::move(deliver)) {}

  // A frame's GPU copy was queued at `now`. Returns its id; the caller keeps the query for it under that id.
  // `afterHandPass`: the host started the frame for a published hand pass (reported as after_hand_pass).
  uint32_t submit(double now, bool afterHandPass = false) {
    if (frames_.size() == kCapacity) report(frames_.front(), XRB_PAGE_FRAME_LOST, now), frames_.pop_front();
    frames_.push_back({++lastId_, now, afterHandPass});
    return lastId_;
  }

  // Reports every frame that is finished, failed or past the limit, oldest first. A frame waits behind an older unfinished
  // one: the GPU runs one context's work in order, and a plugin sees ids in order.
  void poll(double now, const std::function<Probe(uint32_t id)>& probe) {
    while (!frames_.empty()) {
      const Frame f = frames_.front();
      const Probe p = probe(f.id);
      if (p == Probe::pending && now - f.submittedMs < kTimeLimitMs) return;
      frames_.pop_front();
      report(f, p == Probe::done ? XRB_PAGE_FRAME_DONE : p == Probe::failed ? XRB_PAGE_FRAME_LOST : XRB_PAGE_FRAME_TIMED_OUT, now);
    }
  }

  size_t waiting() const { return frames_.size(); }

 private:
  struct Frame { uint32_t id; double submittedMs; bool afterHandPass; };
  void report(const Frame& f, uint32_t status, double now) {
    XrbPageFrameDoneV1 e{};
    e.size = sizeof(e);
    e.frame_id = f.id;
    e.status = status;
    e.submitted_ms = f.submittedMs;
    e.done_ms = now;
    e.after_hand_pass = f.afterHandPass ? 1 : 0;
    if (deliver_) deliver_(e);
  }
  Deliver deliver_;
  std::deque<Frame> frames_;
  uint32_t lastId_ = 0;
};

}  // namespace pageturn
