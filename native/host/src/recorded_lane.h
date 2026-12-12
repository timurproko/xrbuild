#pragma once
// CEF-free per-kind ownership and bounded transaction bookkeeping. The browser bridge supplies
// guard delivery, native injection, replies and delayed tasks; no lane owns a queue or a timer.
#include <cstdint>
#include <optional>
#include <string>
#include <utility>
#include "json_util.h"

namespace recordedinput {
struct LaneTransaction {
  enum Kind { Consumer, Blur, Takeover, Lost } kind = Consumer;
  std::string scope;
  uint64_t seq = 0, op = 0, token = 0;
  bool armed = false, release = false, resynced = false;
  nlohmann::json deferred;
  bool native() const { return kind != Consumer; }
};

template <class P, class PlanT> struct Lane {
  struct Entry : LaneTransaction { PlanT plan; };
  const char* name;
  int index;
  size_t receiptBytes;
  P policy;
  std::string scope;
  std::optional<Entry> tx[2]; // [0] data, [1] reserved cancellation; never a clip queue
  uint64_t token = 0;

  std::string message(const char* suffix = "") const { return std::string("recorded-input-") + name + suffix; }
  uint64_t store(const std::string& id, int slot, Entry entry) {
    entry.scope = id; entry.token = ++token;
    tx[slot] = std::move(entry);
    return token;
  }
  int slotOf(const std::string& id, uint64_t receiptToken) const {
    for (int i = 0; i < 2; ++i) if (tx[i] && tx[i]->scope == id && tx[i]->token == receiptToken) return i;
    return -1;
  }
  // Preserve a takeover's existing deadline. A consumer cancellation or blur gains one on loss.
  bool convertLost() {
    if (!tx[1]) return false;
    const bool needsDeadline = tx[1]->kind != LaneTransaction::Takeover && tx[1]->kind != LaneTransaction::Lost;
    tx[1]->kind = LaneTransaction::Lost; tx[1]->deferred = nullptr;
    return needsDeadline;
  }
  // Used for adopt cancellation and deadline expiry. Late receipts cannot match a removed token.
  std::optional<Entry> takeNative(const std::string& id, uint64_t expectedToken = 0) {
    if (!tx[1] || tx[1]->scope != id || (expectedToken && tx[1]->token != expectedToken)
        || (tx[1]->kind != LaneTransaction::Takeover && tx[1]->kind != LaneTransaction::Lost)) return {};
    auto entry = std::move(tx[1]); tx[1].reset(); return entry;
  }
  void abandon(const std::string& id, bool keepResync = false) {
    if (scope != id) return;
    tx[0].reset(); tx[1].reset(); (void)policy.release();
    // Retain the document only as the addressee of neutral live evidence after an ordinary release.
    if (!keepResync || !policy.awaitingResync()) scope.clear();
  }
};
} // namespace recordedinput
