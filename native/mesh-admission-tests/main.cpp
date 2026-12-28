#include <iostream>
#include <stdexcept>
#include "mesh_admission.h"
#include "mesh_control.h"
using nlohmann::json;
using namespace meshpage;
static void check(bool value, const char* message) { if (!value) throw std::runtime_error(message); }
int main() {
  try {
    check(parseMeshControl("{\"string\":\"[{}]\"}").is_object(), "quoted delimiters are not depth");
    check(!parseMeshControl(std::string(1000, '[') + "0" + std::string(1000, ']')).is_array(), "nested control is bounded before parsing");
    check(!parseMeshControl(std::string(16385, ' ')).is_object(), "control byte bound");
    const std::string url = "https://example.test/apps/surface/?v=1#main", nonce(64, 'a'), token(64, 'b');
    const json record{{"version", 1}, {"mode", "published"}, {"appId", std::string(64, 'c')}, {"url", url}, {"origin", "https://example.test"}, {"route", "/apps/surface/?v=1#main"}};
    auto policy = Policy::read(record, url); check(bool(policy), "valid policy");
    check(!Policy::read(record, "https://other.test/"), "CLI override refused");
    for (auto key : {"origin", "route", "appId", "url", "mode", "version"}) { auto bad = record; bad.erase(key); check(!Policy::read(bad, url), "missing field refused"); }
    auto bad = record; bad["token"] = token; check(!Policy::read(bad, url), "extra credential refused");
    for (const auto& address : {"http://example.test/", "https://u:p@example.test/", "https://example.test/%2e%2e/a/", "https://example.test/a\\b/", "https://example.test/a/../b/", "https://example.test/%00", "https://example.test/%zz"}) {
      auto invalid = record; invalid["url"] = address; check(!Policy::read(invalid, address), "unsafe URL refused");
    }
    Admission a(policy); a.bind(1, "main"); a.loaded(1, "main", url);
    check(!a.issue(2, "main", url, nonce, token), "foreign browser");
    check(!a.issue(1, "child", url, nonce, token), "foreign frame");
    for (const auto& address : {"https://foreign.test/", "https://example.test/apps/other/", "https://example.test/apps/surface/?v=2#main", "https://example.test/apps/surface/?v=1#other", "https://example.test/apps/surface-extra/"}) {
      check(!a.issue(1, "main", address, nonce, token), "foreign origin or route");
    }
    check(a.issue(1, "main", url, nonce, token), "admitted exact document");
    check(!a.issue(1, "main", url, nonce, token), "replayed registration");
    check(!a.request(1, "main", url, nonce, std::string(64, 'd'), 1, "/connect", "epoch-1"), "foreign token");
    check(a.request(1, "main", url, nonce, token, 1, "/connect", "epoch-1"), "one-use admission consumed");
    // Published mesh capabilities retire with their document: only a fresh sequence can retry the bound epoch before streaming.
    check(!a.request(1, "main", url, nonce, token, 1, "/connect", "epoch-1"), "duplicate connect sequence");
    check(!a.request(1, "main", url, nonce, token, 2, "/connect", "epoch-2"), "replayed token cannot replace consumer");
    check(a.request(1, "main", url, nonce, token, 2, "/connect", "epoch-1"), "unfinished negotiation can retry the bound epoch");
    check(!a.request(1, "main", url, nonce, token, 3, "/frame", "epoch-2"), "foreign epoch");
    check(a.request(1, "main", url, nonce, token, 3, "/frame", "epoch-1"), "current frame");
    check(!a.request(1, "main", url, nonce, token, 3, "/frame", "epoch-1"), "duplicate sequence");
    check(!a.request(1, "main", url, nonce, token, 4, "/connect", "epoch-1"), "streaming consumer cannot reconnect");
    check(!a.request(1, "child", url, nonce, token, 4, "/frame", "epoch-1"), "borrowed token in child");
    const auto generation = a.generation(); a.retire();
    check(a.generation() != generation && !a.accepts(1, "main", url, nonce, token), "navigation invalidates pending reply");
    check(!a.issue(1, "main", url, nonce, token), "return to route cannot revive context");
    a.loaded(1, "main", "https://foreign.test/"); check(!a.issue(1, "main", url, nonce, token), "redirect refuses");
    a.loaded(1, "main", url); check(a.issue(1, "main", url, std::string(64, 'e'), std::string(64, 'f')), "fresh reload");
    check(!a.accepts(1, "main", url, nonce, token), "old grant after reload");
    std::cout << "PASS published document admission, frames, exact routes, redirect, reload and replay\n";
    return 0;
  } catch (const std::exception& e) { std::cerr << e.what() << '\n'; return 1; }
}
