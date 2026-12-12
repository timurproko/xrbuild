// CEF/device-free managed keyboard replay policy executable; also included in host-tests.
#include "recorded_keyboard_tests.h"
#include <exception>
int main() {
  try {
    const int failures = testRecordedKeyboard();
    std::printf("recorded keyboard policy: %s\n", failures ? "FAILED" : "passed");
    return failures ? 1 : 0;
  } catch (const std::exception& e) { std::printf("recorded keyboard policy: FAILED (%s)\n", e.what()); return 1; }
}
