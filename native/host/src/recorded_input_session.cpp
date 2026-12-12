#include "recorded_input_session.h"
#include <windows.h>
#include <bcrypt.h>
#include <cmath>
#include <cstring>
#include <limits>

namespace recordedinput {
namespace {
bool hex(const Json& value) {
  return value.is_string() && value.get_ref<const std::string&>().size() == 64 &&
    value.get_ref<const std::string&>().find_first_not_of("0123456789abcdef") == std::string::npos;
}
std::string hexText(const std::vector<uint8_t>& bytes) {
  std::string value; value.reserve(bytes.size() * 2);
  for (auto byte : bytes) { value += "0123456789abcdef"[byte >> 4]; value += "0123456789abcdef"[byte & 15]; } return value;
}
bool equal(const uint8_t* a, const uint8_t* b, size_t count) {
  uint8_t difference = 0; for (size_t i = 0; i < count; ++i) difference |= a[i] ^ b[i]; return difference == 0;
}
}
std::vector<uint8_t> laneMac(const std::string& token, const std::string& prefix, const uint8_t* bytes, size_t size) {
  std::array<uint8_t, 32> key{};
  if (!hex(Json(token)) || size > kLaneBytes + 64) throw std::invalid_argument("native-authentication");
  for (size_t i = 0; i < key.size(); ++i) key[i] = static_cast<uint8_t>(std::stoul(token.substr(i * 2, 2), nullptr, 16));
  BCRYPT_ALG_HANDLE algorithm = nullptr; BCRYPT_HASH_HANDLE hash = nullptr;
  std::vector<uint8_t> result(32);
  bool ok = BCryptOpenAlgorithmProvider(&algorithm, BCRYPT_SHA256_ALGORITHM, nullptr, BCRYPT_ALG_HANDLE_HMAC_FLAG) >= 0;
  if (ok) ok = BCryptCreateHash(algorithm, &hash, nullptr, 0, key.data(), static_cast<ULONG>(key.size()), 0) >= 0;
  if (ok) ok = BCryptHashData(hash, reinterpret_cast<PUCHAR>(const_cast<char*>(prefix.data())), static_cast<ULONG>(prefix.size()), 0) >= 0;
  if (ok && size) ok = BCryptHashData(hash, const_cast<PUCHAR>(bytes), static_cast<ULONG>(size), 0) >= 0;
  if (ok) ok = BCryptFinishHash(hash, result.data(), static_cast<ULONG>(result.size()), 0) >= 0;
  if (hash) BCryptDestroyHash(hash); if (algorithm) BCryptCloseAlgorithmProvider(algorithm, 0);
  SecureZeroMemory(key.data(), key.size());
  if (!ok) throw std::runtime_error("native-authentication"); return result;
}
Json parseLaneJson(const std::string& value) {
  if (value.empty() || value.size() > kLaneBytes) throw std::invalid_argument("native-bound");
  return Json::parse(value, [](int depth, Json::parse_event_t, Json&) {
    if (depth > 64) throw std::invalid_argument("native-depth"); return true;
  });
}
Json environment() {
  char value[32768]{}; const DWORD count = GetEnvironmentVariableA("APP_RECORDED_INPUT", value, sizeof(value));
  SetEnvironmentVariableA("APP_RECORDED_INPUT", nullptr);
  if (!count || count >= sizeof(value)) return nullptr;
  try {
  auto boot = parseLaneJson(std::string(value, count)); SecureZeroMemory(value, sizeof(value));
  if (!boot.is_object() || boot.size() != 5 || boot.value("version", 0) != 1 || !hex(boot.value("token", Json())) || !hex(boot.value("epoch", Json()))
      || !boot.contains("root") || !boot["root"].is_object() || !boot.contains("origin") || !boot["origin"].is_string()) return nullptr;
  const std::string origin = boot["origin"];
  if (origin.size() > 200 || !(origin.starts_with("http://127.0.0.1:") || origin.starts_with("http://localhost:") || origin.starts_with("http://[::1]:"))) return nullptr;
  return boot;
  } catch (...) { SecureZeroMemory(value, sizeof(value)); return nullptr; }
}
Session::Session(Json bootstrap) : bootstrap_(std::move(bootstrap)) {}
Session::~Session() { close(); }
bool Session::start() {
  try {
    const std::string token = bootstrap_.at("token"), epoch = bootstrap_.at("epoch");
    socket_.sessionToken = "recorded-input"; socket_.sessionOrigin = bootstrap_.at("origin");
    socket_.sessionAuthentication = hexText(laneMac(token, "recorded-input/hello/" + epoch, nullptr, 0));
    socket_.sessionPath = "/recorded-input"; socket_.sessionIncomingMaxBytes = kLaneBytes + 41; socket_.sessionFrameType = 34;
    socket_.orderedNext = [this] { return next(); };
    socket_.onMessage = [this](const uint8_t* bytes, size_t count) { receive(bytes, count); };
    socket_.onDisconnect = [this] { fail(); };
    return socket_.start();
  } catch (...) { fail(); return false; }
}
void Session::close() { closed_ = true; socket_.stop(); }
void Session::fail() { if (!closed_.exchange(true) && onLost) onLost(); }
bool Session::publish(Json packet) {
  if (closed_) return false;
  bool ok = false;
  try { packet["version"] = 1; std::lock_guard lock(mutex_); ok = replies_.push(packet.dump()); } catch (...) {}
  if (!ok) fail(); return ok;
}
bool Session::pending(uint64_t id) { std::lock_guard lock(mutex_); return transactions_.contains(id); }
void Session::finish(uint64_t id) { std::lock_guard lock(mutex_); transactions_.finish(id); }
void Session::dispatched() { std::lock_guard lock(mutex_); if (dispatched_) --dispatched_; }
void Session::receive(const uint8_t* bytes, size_t count) {
  if (closed_) return;
  try {
    if (count == 9 && bytes[0] == 111) {
      double p0; memcpy(&p0, bytes + 1, 8); if (!std::isfinite(p0) || p0 < 0) throw std::invalid_argument("native-clock");
      const double clocks[]{p0, channel::hostTimeMs(), channel::hostTimeMs()};
      socket_.publish(static_cast<channel::MessageType>(22), clocks, sizeof(clocks)); return;
    }
    if (count < 42 || count > kLaneBytes + 41 || bytes[0] != 112) throw std::invalid_argument("native-frame");
    // MAC covers a direction/run-bound counter and the untouched UTF-8 request bytes.
    std::vector<uint8_t> signedBytes(bytes + 1, bytes + 9); signedBytes.insert(signedBytes.end(), bytes + 41, bytes + count);
    const auto tag = laneMac(bootstrap_["token"], "recorded-input/core/" + bootstrap_["epoch"].get<std::string>() + "/", signedBytes.data(), signedBytes.size());
    uint64_t counter; memcpy(&counter, bytes + 1, 8);
    if (!equal(tag.data(), bytes + 9, 32) || counter != received_ + 1 || counter > 9007199254740991ULL) throw std::invalid_argument("native-authentication");
    auto packet = parseLaneJson(std::string(reinterpret_cast<const char*>(bytes + 41), count - 41));
    if (!packet.is_object() || packet.value("version", 0) != 1 || !packet.contains("context") || !hex(packet["context"])) throw std::invalid_argument("native-packet");
    const std::string type = packet.value("type", "");
    {
      std::lock_guard lock(mutex_); received_ = counter;
      if (dispatched_ >= kUiTasks) throw std::invalid_argument("native-bound");
      if (type == "request") {
        if (!packet.contains("id") || !packet["id"].is_number_unsigned() || !packet.contains("request") || !packet["request"].is_object()) throw std::invalid_argument("native-operation");
        const std::string role = packet["request"].value("role", ""); const bool data = role == "consume";
        if ((!data && role != "adopt" && role != "control") || (!data && count > kControlBytes + 41) || !transactions_.admit(packet["id"], data)) throw std::invalid_argument("native-capacity");
      } else if (type == "cancel") {
        if (count > 8192 || !packet.contains("id") || !packet["id"].is_number_unsigned()) throw std::invalid_argument("native-operation");
        transactions_.finish(packet["id"]);
      } else if ((type != "bind" && type != "forget") || count > kResponseBytes) throw std::invalid_argument("native-operation");
      ++dispatched_;
    }
    if (!onPacket) throw std::invalid_argument("native-unavailable"); onPacket(std::move(packet));
  } catch (...) { fail(); }
}
std::vector<uint8_t> Session::next() {
  if (closed_) return {};
  try {
    std::optional<std::string> text;
    { std::lock_guard lock(mutex_); text = replies_.pop(); }
    if (!text) return {};
    if (sequence_ == std::numeric_limits<uint32_t>::max()) throw std::invalid_argument("native-sequence");
    channel::Header header{34, 1, 0, ++sequence_, channel::hostTimeMs()};
    std::vector<uint8_t> signedBytes(sizeof(header) + text->size());
    memcpy(signedBytes.data(), &header, sizeof(header)); memcpy(signedBytes.data() + sizeof(header), text->data(), text->size());
    const auto tag = laneMac(bootstrap_["token"], "recorded-input/native/" + bootstrap_["epoch"].get<std::string>() + "/", signedBytes.data(), signedBytes.size());
    std::vector<uint8_t> packet(sizeof(header) + 32 + text->size());
    memcpy(packet.data(), &header, sizeof(header)); memcpy(packet.data() + sizeof(header), tag.data(), 32); memcpy(packet.data() + sizeof(header) + 32, text->data(), text->size()); return packet;
  } catch (...) { fail(); return {}; }
}
} // namespace recordedinput
