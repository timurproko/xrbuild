#include "recorded_hands.h"
#include <stdexcept>
namespace recordedinput::hands {
uint64_t Policy::acquire() {
  if (gated_ || awaiting_) throw std::invalid_argument("source-busy");
  gated_ = true; return ++generation_;
}
ReleaseResult Policy::release() {
  if (gated_) { gated_ = false; awaiting_ = true; ++generation_; }
  return {{}, !awaiting_}; // the runtime's fresh-capture barrier, never native enqueue, proves resync
}
void Policy::failOpen() { gated_ = awaiting_ = false; ++generation_; }
} // namespace recordedinput::hands
