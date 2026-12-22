// CEF/device-free frame-rate governor and pacer tests; also included in host-tests.
#include "frame_governor_tests.h"
int main() {
  const int failures = testFrameGovernors();
  std::printf("frame governor: %s\n", failures ? "FAILED" : "passed");
  return failures ? 1 : 0;
}
