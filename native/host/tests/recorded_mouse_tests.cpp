// CEF/device-free managed mouse replay policy executable; also included in host-tests.
#include "recorded_mouse_tests.h"
int main() {
  const int failures = testRecordedMouse();
  std::printf("recorded mouse policy: %s\n", failures ? "FAILED" : "passed");
  return failures ? 1 : 0;
}
