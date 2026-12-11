// CEF/device-free native lane executable, also enrolled in host-tests.
#include "recorded_input_lane_tests.h"
int main() {
  const int failures = testRecordedInputLane();
  std::printf("recorded-input lane: %s\n", failures ? "FAILED" : "passed");
  return failures ? 1 : 0;
}
