#pragma once
#include <cstdio>
#include "../src/recorded_input_authority.h"

inline int testRecordedInputAuthority() {
  int failures = 0;
  const auto expect = [&](bool value, const char* message) { if (!value) { ++failures; std::printf("FAIL recorded-input: %s\n", message); } };
  using recordedinput::DocumentAuthority;
  using recordedinput::Route;
  const Route root{"http://127.0.0.1:5180/run/fixture", "fixture", "app-input", {"mouse", "keyboard", "hands"}};
  const Route child{"http://127.0.0.1:5180/run/child", "child", "child-input", {"hands"}};
  unsigned issued = 0;
  DocumentAuthority authority("managed-run-1", {root, child}, [&] { return "synthetic-document-token-" + std::to_string(++issued); });
  int grants = 0, retired = 0;
  authority.onGrant = [&](const auto&) { ++grants; };
  authority.onRetire = [&](const auto&) { ++retired; };
  authority.loaded(7, "main", true, root.url); expect(!authority.current(), "unbound host has no grant");
  authority.bind(7); authority.loaded(8, "main", true, root.url); expect(!authority.current(), "foreign browser");
  authority.loaded(7, "subframe", false, root.url); expect(!authority.current(), "subframe");
  authority.loaded(7, "main", true, root.url); expect(bool(authority.current()), "exact root");
  const auto first = authority.current()->generation;
  const auto firstNonce = authority.current()->nonce;
  expect(authority.accepts(7, "main", true, root.url, "managed-run-1", first, firstNonce), "current real context");
  expect(!authority.accepts(8, "main", true, root.url, "managed-run-1", first, firstNonce), "reported identity cannot replace actual browser");
  expect(!authority.accepts(7, "child", true, root.url, "managed-run-1", first, firstNonce), "foreign frame");
  expect(!authority.accepts(7, "main", false, root.url, "managed-run-1", first, firstNonce), "main-frame flag");
  expect(!authority.accepts(7, "main", true, root.url, "old-run", first, firstNonce), "run fence");
  expect(!authority.accepts(7, "main", true, root.url + "?managed=true", "managed-run-1", first, firstNonce), "URL flags not authority");
  authority.beforeBrowse(8, true); authority.beforeBrowse(7, false); expect(bool(authority.current()), "foreign callbacks do not revoke owner");
  authority.beforeBrowse(7, true); expect(!authority.current() && retired == 1, "navigation revokes immediately");
  authority.loaded(7, "main", true, child.url); expect(authority.current()->route.enabledKinds == std::vector<std::string>{"hands"}, "approved child policy");
  const auto second = authority.current()->generation;
  const auto secondNonce = authority.current()->nonce;
  expect(second > first && !authority.accepts(7, "main", true, child.url, "managed-run-1", first, firstNonce), "child never transfers epoch");
  expect(!authority.accepts(7, "main", true, child.url, "managed-run-1", second, firstNonce), "guessing generation cannot grant the old context authority");
  authority.contextLost(7, "main", true, first, firstNonce); expect(bool(authority.current()), "old context release cannot retire replacement");
  authority.contextLost(7, "main", true, second, firstNonce); expect(bool(authority.current()), "guessed release cannot revoke replacement");
  authority.contextLost(7, "main", true, second, secondNonce); expect(!authority.current(), "current context release");
  authority.loaded(7, "main", true, root.url);
  authority.address(7, "main", true, root.url + "#other"); expect(!authority.current(), "same-document address change revokes conservatively");
  authority.loaded(7, "main", true, "https://example.invalid/app"); expect(!authority.current(), "ordinary page/published URL not admitted");
  authority.loaded(7, "main", true, root.url); authority.rendererLost(7); expect(!authority.current(), "renderer loss");
  authority.loaded(7, "replacement", true, root.url); authority.close(7); expect(!authority.current(), "run close");
  authority.bind(7); authority.loaded(7, "replacement", true, root.url); expect(!authority.current(), "closed run cannot reconnect");
  expect(grants == retired, "every issued generation is retired once");
  bool rejected = false; try { DocumentAuthority invalid("managed-run-2", {root, root}, [] { return "synthetic-token"; }); } catch (const std::invalid_argument&) { rejected = true; }
  expect(rejected, "duplicate route is ambiguous");
  DocumentAuthority repeated("managed-run-3", {root}, [] { return "synthetic-repeated-token"; });
  repeated.bind(9); repeated.loaded(9, "main", true, root.url); repeated.loaded(9, "main", true, root.url);
  expect(!repeated.current(), "repeated nonce fails closed");
  DocumentAuthority dynamic("managed-run-4", {root}, [&] { return "synthetic-approved-" + std::to_string(++issued); });
  dynamic.bind(10); dynamic.loaded(10, "main", true, root.url);
  expect(!dynamic.approveNextDocument(child), "core cannot rewrite policy while data authority is active");
  dynamic.beforeBrowse(10, true);
  auto changedRoot = root; changedRoot.enabledKinds.clear();
  expect(!dynamic.approveNextDocument(changedRoot), "immutable root launch policy");
  expect(dynamic.approveNextDocument(child), "trusted core approves exact next child after retirement");
  dynamic.loaded(10, "main", true, child.url); expect(dynamic.current() && dynamic.current()->route.appId == "child", "new child receives its own policy");
  dynamic.close(10); expect(!dynamic.approveNextDocument(root), "approval cannot reopen a closed run");
  return failures;
}
