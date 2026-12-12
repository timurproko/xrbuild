// CEF/device-free slice-A policy executable; also included in host-tests.
#include "recorded_input_authority_tests.h"
int main() {
  const int failures = testRecordedInputAuthority();
  std::printf("recorded-input authority: %s\n", failures ? "FAILED" : "passed");
  return failures ? 1 : 0;
}
