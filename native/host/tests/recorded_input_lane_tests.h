#pragma once
#include "../src/recorded_input_session.h"
#include <cstdio>

inline int testRecordedInputLane() {
  int failures = 0;
  const auto expect = [&](bool ok, const char* message) { if (!ok) { ++failures; std::printf("FAIL native recorded lane: %s\n", message); } };
  recordedinput::Transactions transactions;
  expect(transactions.admit(1, true), "first global data slot");
  expect(!transactions.admit(2, true), "no independent credit for a later kind");
  expect(transactions.admit(3, false), "reserved control while data is blocked");
  expect(!transactions.admit(4, false), "one reserved control slot");
  expect(transactions.finish(1) && transactions.admit(5, true), "cancelled data stays fenced by increasing operation ID");
  expect(!transactions.admit(1, true) && !transactions.finish(900), "late operation cannot affect replacement");
  recordedinput::OrderedReplies replies;
  for (size_t i = 0; i < recordedinput::kOutputCount; ++i) expect(replies.push(std::to_string(i)), "bounded ordered output capacity");
  expect(!replies.push("overflow"), "overflow is refused rather than coalesced");
  for (size_t i = 0; i < recordedinput::kOutputCount; ++i) expect(replies.pop() == std::to_string(i), "FIFO never overwrites an earlier receipt");
  expect(!replies.pop() && !replies.push(std::string(recordedinput::kResponseBytes + 1, 'x')), "finite output byte cap");
  const auto mac = recordedinput::laneMac(std::string(64, '1'), "recorded-input/hello/" + std::string(64, '2'), nullptr, 0);
  std::string hex; for (auto byte : mac) { hex += "0123456789abcdef"[byte >> 4]; hex += "0123456789abcdef"[byte & 15]; }
  expect(hex == "128ce2f5cb4451684390ad6172dd8ed5ebe967b29e2d2b4723ce19b2fdf1bdbe", "shared Node/native role authentication vector");
  expect(recordedinput::laneMac(std::string(64, '1'), "recorded-input/core/" + std::string(64, '2') + "/", nullptr, 0) != mac, "role reflection rejected");
  bool deepRejected = false;
  try { recordedinput::parseLaneJson(std::string(70, '[') + "0" + std::string(70, ']')); } catch (const std::invalid_argument&) { deepRejected = true; }
  expect(deepRejected, "bounded depth before forwarding any JSON to core or renderer");
  expect(recordedinput::kControlBytes >= 1024 * 1024, "reserved control retains the common checkpoint-set budget");
  return failures;
}
