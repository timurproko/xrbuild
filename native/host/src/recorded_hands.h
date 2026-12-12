#pragma once
// CEF-free ownership only. The runtime owns hand processing and live capture watermarks.
#include <cstdint>
#include <vector>
#include <string>
#include "json_util.h"

namespace recordedinput::hands {
struct Plan {
  bool runtime = false;
  std::vector<int> events; // no native hand injection; shared lane accounting stays bounded
  std::vector<std::string> suppress;
  bool empty() const { return !runtime; }
  nlohmann::json guard(uint64_t token) const { return {{"token", token}, {"runtime", true}}; }
};
struct ReleaseResult { Plan cancel; bool resynced = false; };
class Policy {
 public:
  uint64_t acquire();
  bool gated() const { return gated_; }
  bool awaitingResync() const { return awaiting_; }
  uint64_t generation() const { return generation_; }
  Plan takeover() const { return {}; } // no physical buttons or device acquisition to take over
  Plan cancel() const { Plan p; p.runtime = true; return p; }
  ReleaseResult release();
  void resync() { if (!gated_) awaiting_ = false; }
  void failOpen();
 private:
  bool gated_ = false, awaiting_ = false;
  uint64_t generation_ = 0;
};
} // namespace recordedinput::hands
