#pragma once
// CEF-free per-kind ownership and transaction lifetime. Every cleanup owns its document, token
// and absolute deadline from creation; none depends on the later live-input ownership/resync state.
#include <cstdint>
#include <functional>
#include <optional>
#include <string>
#include <utility>
#include "json_util.h"

namespace recordedinput {
struct LaneTransaction {
  enum Kind { Consumer, Blur, Takeover, Lost } kind = Consumer;
  std::string scope;
  uint64_t seq = 0, op = 0, token = 0;
  bool armed = false, release = false, resynced = false, cleanup = false;
  int64_t deadlineMs = 0;
  nlohmann::json deferred;
  bool native() const { return kind != Consumer; }
};

template <class P, class PlanT> struct Lane {
  struct Entry : LaneTransaction { PlanT plan; };
  const char* name;
  int index;
  size_t receiptBytes;
  P policy;
  std::string scope; // live ownership/resync address only, NEVER a cleanup's lifetime address
  std::optional<Entry> tx[2]; // [0] data, [1] reserved cancellation; never a clip queue
  uint64_t token = 0;
  std::function<void(const std::string&, uint64_t)> disarm;

  std::string message(const char* suffix = "") const { return std::string("recorded-input-") + name + suffix; }
  // Sole transaction-ending function: confirm, fail, expiry, cancel, abandon and replacement all use it.
  std::optional<Entry> finish(int slot) {
    if (!tx[slot]) return {};
    auto entry = std::move(tx[slot]); tx[slot].reset();
    if (disarm) disarm(entry->scope, entry->token);
    return entry;
  }
  uint64_t store(const std::string& id, int slot, Entry entry, int64_t nowMs = 0, int64_t timeoutMs = 5000) {
    finish(slot);
    entry.scope = id; entry.token = ++token;
    entry.cleanup = entry.cleanup || slot == 1 || entry.native();
    entry.deadlineMs = entry.cleanup ? nowMs + timeoutMs : 0;
    tx[slot] = std::move(entry);
    return token;
  }
  int slotOf(const std::string& id, uint64_t receiptToken) const {
    for (int i = 0; i < 2; ++i) if (tx[i] && tx[i]->scope == id && tx[i]->token == receiptToken) return i;
    return -1;
  }
  // Loss changes the receipt owner, not the cleanup's original address/token/deadline.
  void convertLost(int slot = 1) {
    if (tx[slot]) { tx[slot]->kind = LaneTransaction::Lost; tx[slot]->deferred = nullptr; }
  }
  std::optional<Entry> expire(const std::string& id, uint64_t expectedToken, int64_t nowMs) {
    const int slot = slotOf(id, expectedToken);
    if (slot < 0 || !tx[slot]->cleanup || nowMs < tx[slot]->deadlineMs) return {};
    return finish(slot);
  }
  std::optional<Entry> takeNative(const std::string& id, uint64_t expectedToken = 0) {
    if (!tx[1] || tx[1]->scope != id || (expectedToken && tx[1]->token != expectedToken)
        || (tx[1]->kind != LaneTransaction::Takeover && tx[1]->kind != LaneTransaction::Lost)) return {};
    return finish(1);
  }
  void abandon(const std::string& id, bool keepResync = false) {
    // Cleanup can outlive policy ownership and even its resync address. Use each transaction's own scope.
    for (int slot = 0; slot < 2; ++slot) if (tx[slot] && tx[slot]->scope == id) finish(slot);
    if (scope != id) return;
    (void)policy.release();
    if (!keepResync || !policy.awaitingResync()) scope.clear();
  }
};
} // namespace recordedinput
