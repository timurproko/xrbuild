#pragma once
// Finite non-coalescing transaction slots and output queue. No CEF, kind codecs or replay clock.
#include <cstdint>
#include <deque>
#include <map>
#include <optional>
#include <string>

namespace recordedinput {
constexpr size_t kLaneBytes = 2 * 1024 * 1024 + 131072;
constexpr size_t kControlBytes = 1024 * 1024 + 32768; // common coordinator's whole checkpoint-set budget
constexpr size_t kResponseBytes = 32768, kOutputCount = 16, kUiTasks = 8;
class Transactions {
 public:
  bool admit(uint64_t id, bool data) {
    if (!id || id > 9007199254740991ULL || id <= last_ || pending_.size() >= 2) return false;
    for (const auto& [key, isData] : pending_) if (isData == data) return false;
    last_ = id; pending_.emplace(id, data); return true;
  }
  bool contains(uint64_t id) const { return pending_.contains(id); }
  bool finish(uint64_t id) { return pending_.erase(id) != 0; }
 private:
  uint64_t last_ = 0;
  std::map<uint64_t, bool> pending_;
};
class OrderedReplies {
 public:
  bool push(std::string message) {
    if (message.empty() || message.size() > kResponseBytes || queue_.size() >= kOutputCount) return false;
    queue_.push_back(std::move(message)); return true;
  }
  std::optional<std::string> pop() {
    if (queue_.empty()) return {};
    auto message = std::move(queue_.front()); queue_.pop_front(); return message;
  }
  size_t size() const { return queue_.size(); }
 private:
  std::deque<std::string> queue_;
};
} // namespace recordedinput
