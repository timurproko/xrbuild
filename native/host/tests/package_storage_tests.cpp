#include "host_config.h"

#include <cstdio>

int main() {
  int failures = 0;
  const auto check = [&](bool passed, const char* message) {
    if (!passed) { std::fprintf(stderr, "%s\n", message); ++failures; }
  };
  const auto read = [](const char* text) { return hostcfg::readPackageStorage(nlohmann::json::parse(text)); };

  const auto assigned = read(R"({"packageStorage":{"version":1,"domain":"Example Company","packageId":"Showroom"}})");
  check(assigned.present && assigned.valid && assigned.domain == "Example Company" && assigned.packageId == "Showroom", "assigned storage contract");
  const auto unassigned = read(R"({"packageStorage":{"version":1,"domain":null,"packageId":"Showroom"}})");
  check(unassigned.present && unassigned.valid && unassigned.domain.empty(), "unassigned storage contract");
  check(!read(R"({"dataFolder":"Apps"})").present, "legacy contract remains distinct");
  for (const char* text : {
      R"({"packageStorage":{"version":1,"domain":null,"packageId":"hOsT"}})",
      R"({"packageStorage":{"version":1,"domain":"../other","packageId":"Showroom"}})",
      R"({"packageStorage":{"version":1,"domain":null,"packageId":"NUL"}})",
      R"({"packageStorage":{"version":2,"domain":null,"packageId":"Showroom"}})",
      R"({"packageStorage":{"version":1,"packageId":"Showroom"}})",
      R"({"dataFolder":"Apps","packageStorage":{"version":1,"domain":null,"packageId":"Showroom"}})"}) {
    const auto rejected = read(text);
    check(rejected.present && !rejected.valid, "invalid storage contract rejected");
  }
  std::printf("package storage: %s\n", failures ? "FAILED" : "passed");
  return failures ? 1 : 0;
}
