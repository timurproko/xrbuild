#pragma once
#include <nlohmann/json.hpp>
#include <cstdio>
#include <string>

namespace session {
// The panel parses every "@provider " line of this stdout, and LOGI prints to the same stdout from the transport and
// provider threads. One stdio call holds the stream lock for the whole line, so a log line never lands inside an
// event; std::cout << pieces did not, and a "[channel] page connected" line once split an event.
inline void event(const nlohmann::json& data) {
  const std::string line = "@provider " + data.dump(-1, ' ', false, nlohmann::json::error_handler_t::replace) + "\n";
  std::fwrite(line.data(), 1, line.size(), stdout);
  std::fflush(stdout);
}
}  // namespace session
