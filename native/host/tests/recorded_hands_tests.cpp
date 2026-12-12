#include "recorded_hands.h"
#include <cstdio>
#include <stdexcept>
int main() {
  int failures = 0;
#define CHECK(x) do { if (!(x)) { std::printf("line %d: %s\n", __LINE__, #x); ++failures; } } while (0)
  recordedinput::hands::Policy p;
  CHECK(!p.gated() && !p.awaitingResync()); CHECK(p.takeover().empty());
  CHECK(p.acquire() == 1); CHECK(p.gated()); CHECK(!p.cancel().empty());
  try { p.acquire(); CHECK(false); } catch (const std::invalid_argument&) {}
  CHECK(!p.release().resynced); CHECK(!p.gated() && p.awaitingResync());
  CHECK(!p.release().resynced); // repeated cleanup cannot claim a fresh publication
  try { p.acquire(); CHECK(false); } catch (const std::invalid_argument&) {}
  p.resync(); CHECK(!p.awaitingResync()); CHECK(p.release().resynced);
  p.acquire(); p.failOpen(); CHECK(!p.gated() && !p.awaitingResync());
  p.acquire(); p.release(); p.failOpen(); CHECK(!p.gated() && !p.awaitingResync());
  std::printf("recorded hands policy: %s\n", failures ? "FAILED" : "passed"); return failures ? 1 : 0;
}
