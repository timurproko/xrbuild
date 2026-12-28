#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <bcrypt.h>
#include "packaged_mesh.h"
#include "mesh_control.h"
#include "prerequisite_lifecycle.h"
#include "verified_runtime.h"
#include <atomic>
#include <condition_variable>
#include <filesystem>
#include <fstream>
#include <mutex>
#include <set>
#include <thread>
#include <vector>
#include <algorithm>
#include <cmath>
#include <cctype>
#include <cwctype>
#include <climits>
#include <functional>
#include <unordered_set>
using nlohmann::json;
namespace {
constexpr uint32_t magic = 0x314d5258, maxPacket = 2 * 1024 * 1024;
// Compatibility for older clients only. Standard runtime clients send their shared policy explicitly.
constexpr uint64_t legacySourceAgeMs = 100, maxSourceAgeMs = 2000;
std::wstring wide(const std::string& s) {
  const int n = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, s.data(), int(s.size()), nullptr, 0);
  if (!n && !s.empty()) throw std::runtime_error("Invalid mesh path");
  std::wstring out(n, 0); if (n) MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, s.data(), int(s.size()), out.data(), n); return out;
}
std::string utf8(const std::wstring& s) {
  const int n = WideCharToMultiByte(CP_UTF8, 0, s.data(), int(s.size()), nullptr, 0, nullptr, nullptr);
  std::string out(n, 0); WideCharToMultiByte(CP_UTF8, 0, s.data(), int(s.size()), out.data(), n, nullptr, nullptr); return out;
}
std::string hex(const unsigned char* b, size_t n) { std::string s; const char* h = "0123456789abcdef"; for (size_t i = 0; i < n; ++i) { s += h[b[i] >> 4]; s += h[b[i] & 15]; } return s; }
std::string randomId() { unsigned char b[32]; if (BCryptGenRandom(nullptr, b, sizeof(b), BCRYPT_USE_SYSTEM_PREFERRED_RNG)) throw std::runtime_error("Mesh credential unavailable"); return hex(b, sizeof(b)); }
std::filesystem::path contained(const std::filesystem::path& root, const std::string& relative) {
  if (relative.empty() || relative.size() > 240 || relative.find_first_of("\\:") != std::string::npos || relative.front() == '/') throw std::runtime_error("Unsafe mesh path");
  auto p = root;
  for (auto& part : std::filesystem::path(wide(relative))) {
    if (part == L"." || part == L".." || part.empty()) throw std::runtime_error("Unsafe mesh path");
    p /= part;
    const auto attributes = GetFileAttributesW(p.c_str());
    if (attributes == INVALID_FILE_ATTRIBUTES || attributes & FILE_ATTRIBUTE_REPARSE_POINT) throw std::runtime_error("Missing or linked mesh runtime");
  }
  return p;
}
// The only refusal that a private verified copy can resolve: an install that shares runtime files through hard links.
struct LinkedRuntime : std::runtime_error { using std::runtime_error::runtime_error; };
bool writeAll(HANDLE h, const void* p, DWORD n);
// Executed bytes must have exactly one link. A copy source (copyTo) may be linked: its bytes are hashed while copied.
std::string hashFile(const std::filesystem::path& p, const std::function<bool()>& active, uint64_t& bytes, HANDLE copyTo = nullptr) {
  HANDLE file = CreateFileW(p.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, nullptr);
  if (file == INVALID_HANDLE_VALUE) throw std::runtime_error("Missing mesh runtime file");
  BY_HANDLE_FILE_INFORMATION info{};
  bool ok = GetFileInformationByHandle(file, &info) && !(info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT));
  if (ok && !copyTo && info.nNumberOfLinks != 1) { CloseHandle(file); throw LinkedRuntime("Linked mesh runtime file (" + std::to_string(info.nNumberOfLinks) + " links)"); }
  BCRYPT_ALG_HANDLE alg = nullptr; BCRYPT_HASH_HANDLE hash = nullptr;
  ok = ok && !BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0) && !BCryptCreateHash(alg, &hash, nullptr, 0, nullptr, 0, 0);
  unsigned char buffer[65536], result[32]; DWORD n = 0;
  while (ok) { if (!active()) { ok = false; break; } if (!ReadFile(file, buffer, sizeof(buffer), &n, nullptr)) { ok = false; break; } if (!n) break; bytes += n; ok = !BCryptHashData(hash, buffer, n, 0) && (!copyTo || writeAll(copyTo, buffer, n)); }
  if (ok) ok = !BCryptFinishHash(hash, result, sizeof(result), 0);
  if (hash) BCryptDestroyHash(hash); if (alg) BCryptCloseAlgorithmProvider(alg, 0); CloseHandle(file);
  if (!ok) throw std::runtime_error("Unsafe mesh runtime file"); return hex(result, sizeof(result));
}
std::string sha256Hex(const std::string& bytes) {
  BCRYPT_ALG_HANDLE alg = nullptr; unsigned char digest[32];
  const bool ok = !BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0)
    && !BCryptHash(alg, nullptr, 0, reinterpret_cast<PUCHAR>(const_cast<char*>(bytes.data())), ULONG(bytes.size()), digest, sizeof(digest));
  if (alg) BCryptCloseAlgorithmProvider(alg, 0);
  if (!ok) throw std::runtime_error("Mesh hash unavailable"); return hex(digest, sizeof(digest));
}
// Incremental SHA-256 over BCrypt, the same provider hashFile uses.
struct Sha256 {
  BCRYPT_ALG_HANDLE alg = nullptr; BCRYPT_HASH_HANDLE hash = nullptr;
  Sha256() { if (BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0) || BCryptCreateHash(alg, &hash, nullptr, 0, nullptr, 0, 0)) { close(); throw std::runtime_error("Mesh hash unavailable"); } }
  Sha256(const Sha256&) = delete; Sha256& operator=(const Sha256&) = delete;
  ~Sha256() { close(); }
  void close() noexcept { if (hash) BCryptDestroyHash(hash); if (alg) BCryptCloseAlgorithmProvider(alg, 0); hash = nullptr; alg = nullptr; }
  void update(const unsigned char* data, size_t n) { if (n && BCryptHashData(hash, const_cast<PUCHAR>(data), ULONG(n), 0)) throw std::runtime_error("Mesh hash unavailable"); }
  std::string finish() { unsigned char digest[32]; if (BCryptFinishHash(hash, digest, sizeof(digest), 0)) throw std::runtime_error("Mesh hash unavailable"); return hex(digest, sizeof(digest)); }
};
uint32_t crc32(uint32_t crc, const unsigned char* data, size_t n) {
  static const auto table = [] { std::vector<uint32_t> t(256); for (uint32_t i = 0; i < 256; ++i) { uint32_t c = i; for (int k = 0; k < 8; ++k) c = c & 1 ? 0xEDB88320u ^ (c >> 1) : c >> 1; t[i] = c; } return t; }();
  crc = ~crc; for (size_t i = 0; i < n; ++i) crc = table[(crc ^ data[i]) & 0xff] ^ (crc >> 8); return ~crc;
}
uint16_t le16(const unsigned char* p) { return uint16_t(p[0] | p[1] << 8); }
uint32_t le32(const unsigned char* p) { return uint32_t(p[0]) | uint32_t(p[1]) << 8 | uint32_t(p[2]) << 16 | uint32_t(p[3]) << 24; }
[[noreturn]] void malformedArchive(const std::string& rule) { throw std::runtime_error("Mesh archive malformed: " + rule); }
bool readAt(HANDLE h, uint64_t at, void* out, DWORD n) {
  auto b = static_cast<char*>(out);
  while (n) { OVERLAPPED o{}; o.Offset = DWORD(at); o.OffsetHigh = DWORD(at >> 32); DWORD count = 0; if (!ReadFile(h, b, n, &count, &o) || !count) return false; b += count; at += count; n -= count; }
  return true;
}
// One member of a `zip-stored-v1` runtime archive, from its central directory entry.
struct ArchiveMember { std::string name; uint32_t local = 0, size = 0, crc = 0; };
// Reads and checks the layout of a stored classic ZIP: an end record with no comment, a central directory that ends where
// the end record starts, stored members without extras in strictly increasing UTF-8 byte order, contiguous from offset
// zero. Local headers are checked against these entries while the archive is streamed.
std::vector<ArchiveMember> archiveDirectory(HANDLE file, uint64_t size, std::vector<unsigned char>& directory) {
  if (size < 22 || size >= 0xffffffffull) malformedArchive("size");
  unsigned char end[22];
  if (!readAt(file, size - 22, end, 22)) malformedArchive("truncated");
  if (le32(end) != 0x06054b50 || le16(end + 4) || le16(end + 6) || le16(end + 20)) malformedArchive("end record");
  const uint32_t count = le16(end + 8), directorySize = le32(end + 12), directoryAt = le32(end + 16);
  if (count != le16(end + 10) || count > 32768 || uint64_t(directoryAt) + directorySize != size - 22) malformedArchive("directory bounds");
  directory.resize(directorySize);
  if (directorySize && !readAt(file, directoryAt, directory.data(), directorySize)) malformedArchive("truncated");
  std::vector<ArchiveMember> members; members.reserve(count);
  size_t at = 0; uint64_t expected = 0;
  for (uint32_t i = 0; i < count; ++i) {
    if (at + 46 > directory.size() || le32(&directory[at]) != 0x02014b50) malformedArchive("directory entry");
    const auto* e = &directory[at];
    const uint16_t nameLength = le16(e + 28);
    if (le16(e + 8) != 0x0800 || le16(e + 10) != 0 || le32(e + 20) != le32(e + 24) || le16(e + 30) || le16(e + 32) || le16(e + 34) || le16(e + 36) || le32(e + 38))
      malformedArchive("entry must be stored with no extras");
    if (at + 46 + nameLength > directory.size()) malformedArchive("directory entry");
    ArchiveMember member; member.name.assign(reinterpret_cast<const char*>(e + 46), nameLength);
    member.crc = le32(e + 16); member.size = le32(e + 24); member.local = le32(e + 42);
    if (!members.empty() && !(members.back().name < member.name)) malformedArchive("member order");
    if (member.local != expected) malformedArchive("members must be contiguous");
    expected = uint64_t(member.local) + 30 + nameLength + member.size;
    at += 46 + nameLength; members.push_back(std::move(member));
  }
  if (at != directory.size() || expected != directoryAt) malformedArchive("trailing or missing bytes");
  directory.insert(directory.end(), end, end + 22);
  return members;
}
// Log causes name package-relative files only; filesystem errors would carry absolute paths.
// Call only inside a catch handler: the host builds without RTTI, so the cause is told apart by rethrowing.
std::string currentCause() {
  try { throw; }
  catch (const std::filesystem::filesystem_error& e) { return "filesystem error " + std::to_string(e.code().value()); }
  catch (const std::exception& e) { return e.what(); }
  catch (...) { return {}; }
}
// \\?\ form of an absolute local or UNC path, so the host's own copy and checks are not bound by MAX_PATH.
std::filesystem::path extendedPath(const std::filesystem::path& path) {
  const auto plain = std::filesystem::absolute(path).lexically_normal().make_preferred().wstring();
  if (plain.rfind(L"\\\\?\\", 0) == 0) return plain;
  if (plain.rfind(L"\\\\", 0) == 0) return L"\\\\?\\UNC\\" + plain.substr(2);
  return L"\\\\?\\" + plain;
}
// Removes a folder this host owns. A reparse point is removed itself, never followed.
void removeTree(const std::filesystem::path& p) noexcept {
  try {
    const auto attributes = GetFileAttributesW(p.c_str());
    if (attributes == INVALID_FILE_ATTRIBUTES) return;
    if (attributes & FILE_ATTRIBUTE_REPARSE_POINT) { attributes & FILE_ATTRIBUTE_DIRECTORY ? RemoveDirectoryW(p.c_str()) : DeleteFileW(p.c_str()); return; }
    if (attributes & FILE_ATTRIBUTE_DIRECTORY) {
      std::vector<std::filesystem::path> children; std::error_code error;
      for (std::filesystem::directory_iterator it(p, error), end; !error && it != end; it.increment(error)) children.push_back(it->path());
      for (const auto& child : children) removeTree(child);
      RemoveDirectoryW(p.c_str()); return;
    }
    if (attributes & FILE_ATTRIBUTE_READONLY) SetFileAttributesW(p.c_str(), attributes & ~FILE_ATTRIBUTE_READONLY);
    DeleteFileW(p.c_str());
  } catch (...) {}
}
bool readAll(HANDLE h, void* p, DWORD n) { auto b = static_cast<char*>(p); while (n) { DWORD count; if (!ReadFile(h, b, n, &count, nullptr) || !count) return false; b += count; n -= count; } return true; }
bool writeAll(HANDLE h, const void* p, DWORD n) { auto b = static_cast<const char*>(p); while (n) { DWORD count; if (!WriteFile(h, b, n, &count, nullptr) || !count) return false; b += count; n -= count; } return true; }
std::vector<char> packet(const json& j) { auto s = j.dump(); if (s.size() > 16384) throw std::runtime_error("Mesh control too large"); uint32_t header[]{magic, uint32_t(s.size()), 0}; std::vector<char> b(12 + s.size()); memcpy(b.data(), header, 12); memcpy(b.data() + 12, s.data(), s.size()); return b; }
bool safeInteger(const json& v) { return v.is_number_integer() && v.get<double>() >= 0 && v.get<double>() <= 9007199254740991.; }
bool validQuaternion(const json& q) {
  if (!q.is_array() || q.size() != 4) return false;
  double sum = 0;
  for (const auto& n : q) { if (!n.is_number() || !std::isfinite(n.get<double>())) return false; sum += n.get<double>() * n.get<double>(); }
  return std::abs(std::sqrt(sum) - 1.0) <= 1e-3;
}
bool validFrame(const json& f) {
  if (!f.is_object() || f.value("type", "") != "frame" || !safeInteger(f.at("sequence")) || !safeInteger(f.at("revision")) || !f.at("sentMs").is_number() || !f.at("sampleMs").is_number() || !f.at("hands").is_array() || f["hands"].size() > 2) return false;
  if (f.contains("maxAgeMs") && (!safeInteger(f["maxAgeMs"]) || f["maxAgeMs"].get<double>() < legacySourceAgeMs || f["maxAgeMs"].get<double>() > maxSourceAgeMs)) return false;
  std::vector<int64_t> ids;
  for (const auto& hand : f["hands"]) {
    if (!safeInteger(hand.at("id"))) return false;
    const auto id = hand["id"].get<int64_t>();
    if (std::find(ids.begin(), ids.end(), id) != ids.end()) return false; ids.push_back(id);
    const auto side = hand.value("handedness", "");
    if (side != "left" && side != "right" && side != "unknown") return false;
    const auto& points = hand.at("keypoints"); if (!points.is_array() || points.size() != 21) return false;
    for (const auto& point : points) { if (!point.is_array() || point.size() != 3) return false; for (const auto& n : point) if (!n.is_number() || !std::isfinite(n.get<double>())) return false; }
    if (hand.contains("jointFrames")) {
      const auto& frames = hand["jointFrames"]; if (!frames.is_array() || frames.size() != 21) return false;
      if (!std::all_of(frames.begin(), frames.end(), validQuaternion)) return false;
    }
    if (hand.contains("thumbRestFrame") && (!hand.contains("jointFrames") || side == "unknown" || !validQuaternion(hand["thumbRestFrame"]))) return false;
    if (hand.contains("observations")) for (const auto key : {"confidence", "supported", "ageMs"}) {
      const auto& values = hand["observations"].at(key); if (!values.is_array() || values.size() != 21) return false;
      for (const auto& n : values) if (!n.is_null() && (std::string(key) == "supported" ? !n.is_boolean() : !n.is_number() || !std::isfinite(n.get<double>()) || n.get<double>() < 0 || std::string(key) == "confidence" && n.get<double>() > 1)) return false;
    }
  }
  return true;
}
bool text(const json& value, size_t max, bool allowEmpty = false) {
  if (!value.is_string()) return false;
  const auto& s = value.get_ref<const std::string&>();
  return (allowEmpty || !s.empty()) && s.size() <= max * 4 && wide(s).size() <= max
    && std::none_of(s.begin(), s.end(), [](unsigned char c) { return c < 32 || c == 127; });
}
bool identifier(const json& value, size_t max) {
  if (!text(value, max)) return false;
  const auto& s = value.get_ref<const std::string&>();
  return s.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-") == std::string::npos
    && std::isalnum(static_cast<unsigned char>(s.front()));
}
bool relativePath(const json& value) {
  if (!text(value, 240)) return false;
  const auto& s = value.get_ref<const std::string&>();
  if (s.front() == '/' || s.find_first_of("\\:") != std::string::npos) return false;
  size_t at = 0;
  while (at <= s.size()) {
    const auto end = s.find('/', at);
    const auto part = s.substr(at, end == std::string::npos ? end : end - at);
    if (part.empty() || part == "." || part == "..") return false;
    if (end == std::string::npos) return true;
    at = end + 1;
  }
  return false;
}
bool sha256(const json& value) {
  return text(value, 64) && value.get_ref<const std::string&>().size() == 64
    && value.get_ref<const std::string&>().find_first_not_of("0123456789abcdef") == std::string::npos;
}
struct ManifestMetadata { int protocol = 1, preparationMs = 10000; bool observations = false, progress = false, jointFrames = false, archive = false; };
ManifestMetadata manifestMetadata(const json& m) {
  // Validate every consumed field before creating a thread. at() reports missing fields by
  // exception, unlike const operator[] whose assertion could terminate the owning host.
  const auto invalid = [] { throw std::runtime_error("Invalid mesh manifest"); };
  if (!m.is_object() || !safeInteger(m.at("version")) || m.at("version") != 1
    || !safeInteger(m.at("protocolVersion")) || (m.at("protocolVersion") != 1 && m.at("protocolVersion") != 2)
    || !text(m.at("owner"), 160) || !identifier(m.at("id"), 128)
    || !safeInteger(m.at("settingsVersion")) || m.at("settingsVersion").get<double>() < 1 || m.at("settingsVersion").get<double>() > INT_MAX
    || !relativePath(m.at("program")) || !sha256(m.at("supervisorSha256"))) invalid();
  const auto owner = m.at("owner").get<std::string>();
  const auto colon = owner.find(':');
  if (colon == std::string::npos || (owner.substr(0, colon) != "workspace" && owner.substr(0, colon) != "bundled")
    || !identifier(owner.substr(colon + 1), 128)) invalid();
  if (m.contains("cwd") && m.at("cwd") != "." && !relativePath(m.at("cwd"))) invalid();
  const auto& args = m.at("args");
  if (!args.is_array() || args.size() > 16) invalid();
  for (const auto& arg : args) if (!text(arg, 256, true)) invalid();
  const auto& settings = m.at("settings");
  if (!settings.is_object() || settings.size() > 8 || settings.dump().size() > 2048) invalid();
  for (const auto& [key, value] : settings.items()) {
    if (!identifier(key, 64) || !(value.is_boolean() || value.is_number() && std::isfinite(value.get<double>()) || text(value, 80))) invalid();
  }
  ManifestMetadata metadata; metadata.protocol = m.at("protocolVersion").get<int>();
  if (m.contains("preparationTimeoutMs")) {
    const auto& timeout = m.at("preparationTimeoutMs");
    if (!safeInteger(timeout) || timeout.get<double>() < 1000 || timeout.get<double>() > 120000) invalid();
    metadata.preparationMs = timeout.get<int>();
  }
  const auto& capabilities = m.at("capabilities");
  if (!capabilities.is_array() || capabilities.size() > 4 || metadata.protocol == 1 && !capabilities.empty()) invalid();
  std::set<std::string> seen;
  for (const auto& value : capabilities) {
    if (!text(value, 64)) invalid();
    const auto capability = value.get<std::string>();
    if (!seen.insert(capability).second || (capability != "final-pose-observations-v1" && capability != "live-configure-v1" && capability != "preparation-progress-v1" && capability != "joint-frames-v1")) invalid();
    if (capability == "final-pose-observations-v1") metadata.observations = true;
    if (capability == "preparation-progress-v1") metadata.progress = true;
    if (capability == "joint-frames-v1") metadata.jointFrames = true;
  }
  const auto& files = m.at("files");
  if (!files.is_array() || files.empty() || files.size() > 32768) invalid();
  seen.clear(); bool program = false;
  for (const auto& file : files) {
    if (!file.is_object() || !relativePath(file.at("file")) || !sha256(file.at("sha256"))) invalid();
    auto name = file.at("file").get<std::string>();
    if (name == m.at("program").get<std::string>()) program = true;
    std::transform(name.begin(), name.end(), name.begin(), [](unsigned char c) { return char(std::tolower(c)); });
    if (name == "mesh.json" || !seen.insert(name).second) invalid();
  }
  if (!program) invalid();
  if (m.contains("archive")) {
    // A runtime packaged as one stored archive (`zip-stored-v1`) beside mesh.json; its bytes are pinned here.
    const auto& a = m.at("archive");
    if (!a.is_object() || a.size() != 4 || a.value("format", "") != "zip-stored-v1" || a.value("file", "") != "runtime.zip"
      || !sha256(a.at("sha256")) || !safeInteger(a.at("size")) || a.at("size").get<double>() < 22 || a.at("size").get<double>() >= 4294967295.) invalid();
    // The archive sits beside mesh.json in hand-mesh/: neither name can also be a runtime file.
    if (seen.count("runtime.zip")) invalid();
    metadata.archive = true;
  }
  return metadata;
}
bool empty(HANDLE job) { JOBOBJECT_BASIC_ACCOUNTING_INFORMATION info{}; return QueryInformationJobObject(job, JobObjectBasicAccountingInformation, &info, sizeof(info), nullptr) && !info.ActiveProcesses; }
// Launch-local ownership until publication; the job itself outlives prepare.join().
struct LaunchHandles {
  HANDLE input = nullptr, output = nullptr;
  PROCESS_INFORMATION process{};
  ~LaunchHandles() {
    if (process.hProcess) { TerminateProcess(process.hProcess, 4); WaitForSingleObject(process.hProcess, 5000); CloseHandle(process.hProcess); }
    if (process.hThread) CloseHandle(process.hThread);
    if (input) CloseHandle(input); if (output) CloseHandle(output);
  }
};
bool socketWrite(SOCKET s, const char* data, size_t n) { while (n) { const int sent = send(s, data, int(n), 0); if (sent <= 0) return false; data += sent; n -= sent; } return true; }
}
struct PackagedMesh::Impl {
  std::atomic<bool> running{false}, verifying{false};
  // A full 1.23 GB / 22,688-file first pass measured 107.9 s with antivirus.
  // Five minutes gives a finite 2.7x margin without spending processor preparation.
  static constexpr uint64_t verificationAllowanceMs = 300000;
  // A hard-linked install adds one private copy (about 1.1 GB) to verification, with its own fixed allowance.
  static constexpr uint64_t copyAllowanceMs = 900000;
  // The processor (for example an embedded Python) may not be long-path aware: every copied file must fit MAX_PATH.
  static constexpr size_t maxRunPath = MAX_PATH - 1;
  std::atomic<uint64_t> extraVerificationMs{0};
  std::wstring privateRoot;
  std::function<void(const std::string&)> log;
  std::shared_ptr<VerifiedRuntime> runtime;
  std::string manifestBytes;
  void logLine(const std::string& text) const noexcept { if (log) try { log(text); } catch (...) {} }
#ifdef PACKAGED_MESH_TESTING
  TestHooks hooks;
#endif
  uint64_t now() const {
#ifdef PACKAGED_MESH_TESTING
    if (hooks.now) return hooks.now();
#endif
    return GetTickCount64();
  }
  uint64_t verificationLimit() const {
#ifdef PACKAGED_MESH_TESTING
    return hooks.verificationLimitMs + extraVerificationMs;
#else
    return verificationAllowanceMs + extraVerificationMs;
#endif
  }
  uint64_t copyAllowance() const {
#ifdef PACKAGED_MESH_TESTING
    return hooks.copyAllowanceMs;
#else
    return copyAllowanceMs;
#endif
  }
  bool bridgeMode = false;
  std::function<bool()> admitted;
  bool current() const { return !admitted || admitted(); }
  bool verificationCurrent() const { return running && verifying && current() && now() - started <= verificationLimit(); }
  HANDLE job = nullptr, child = nullptr, input = nullptr, output = nullptr, verificationThread = nullptr;
  SOCKET listener = INVALID_SOCKET;
  std::atomic<SOCKET> client{INVALID_SOCKET};
  std::thread reader, server, watch, prepare;
  bool sockets = false;
  mutable std::mutex mutex;
  std::mutex writer;
  std::condition_variable cv;
  json manifest, frame, prerequisiteEvidence;
  std::shared_ptr<prerequisite::Gate> prerequisite;
  ManifestMetadata metadata;
  std::set<std::string> retiredEpochs;
  std::string token, runId, epoch, phase = "Stopped", reason;
  std::vector<char> result;
  uint64_t lastRequest = 0, started = 0, consumerSince = 0, preparingAt = 0, dispatched = 0, deliveredAt = 0;
  uint64_t verifiedFiles = 0, verifiedBytes = 0, verificationMs = 0, preparationMs = 0;
  uint64_t launchGeneration = 0, supervisorLaunchMs = 0;
  json failureMeasurements;
  bool verificationState = false;
  // The page offered joint-frames-v1 on its last connect; the processor only sees joint frames when it also declared them.
  bool jointFramesConsumer = false;
  bool thumbRestFramesConsumer = false;
  std::string visiblePhase() const { return phase == "AwaitingPrerequisite" ? "Stopped" : phase == "Verifying" && !verificationState ? "Preparing" : phase; }
  uint64_t executingMaxAgeMs = legacySourceAgeMs, deliveredMaxAgeMs = legacySourceAgeMs;
  int64_t sequence = -1;
  bool executing = false, connected = false, ready = false;
  // The page's one loading bar, which never goes back; null until something is reported. Host runtime work
  // (unpacking an archive, verifying a copy) fills its first `runtimeShare`; the reports of a processor that
  // declared preparation-progress-v1 (0 to 1) fill the rest. The step names the work the bar shows.
  json preparationProgress, preparationStep;
  // Each start's runtime share of the bar, estimated against the processor's own preparation.
  static constexpr double archiveShare = 0.35, reuseShare = 0.1, copyShare = 0.3;
  double runtimeShare = 0;
  // Runtime work fills [base, base + span] of the runtime share.
  double progressBase = 0, progressSpan = 0; uint64_t progressTotal = 0, progressDone = 0;
  // Locked. A value below the bar is not shown, and neither is its step.
  void showProgress(double value, const json& step) {
    if (preparationProgress.is_number() && value < preparationProgress.get<double>()) return;
    preparationProgress = value; preparationStep = step;
  }
  void progressBegin(double share, double base, double span, uint64_t total) {
    std::lock_guard lock(mutex); if (phase == "Failed" || !running) return;
    runtimeShare = std::max(runtimeShare, share);
    progressBase = base; progressSpan = span; progressTotal = total; progressDone = 0; showProgress(runtimeShare * base, "runtime");
  }
  void progressAdd(uint64_t bytes) {
    std::lock_guard lock(mutex); if (!progressSpan || phase == "Failed" || !running) return;
    progressDone += bytes;
    showProgress(runtimeShare * (progressBase + progressSpan * (progressTotal ? std::min(1.0, double(progressDone) / double(progressTotal)) : 1.0)), "runtime");
  }
  // The runtime share stays full until the processor's first report moves the bar on.
  void progressEnd() { std::lock_guard lock(mutex); if (phase == "Failed" || !running) return; progressSpan = 0; showProgress(runtimeShare, "runtime"); }
  // Locked. A processor report: its value maps into the rest of the bar; a null value keeps the bar and takes the step.
  void processorProgress(const json& value, const json& step) {
    if (value.is_null()) { preparationStep = step; return; }
    showProgress(runtimeShare + (1 - runtimeShare) * value.get<double>(), step);
  }
  bool modern() const noexcept { return metadata.protocol == 2; }
  // A published page only proves it received the negotiation when its first valid frame arrives.
  bool activeConsumer() const { return connected && (!bridgeMode || sequence >= 0); }
  bool initialConsumerExpired(uint64_t time) const { return !activeConsumer() && time - consumerSince > 30000; }
  // Stable priority if several independent budgets expire on the same inspection.
  const char* timeoutCause(uint64_t time) const {
    if (phase == "Failed" || !running || phase == "AwaitingPrerequisite") return nullptr;
    if (phase == "Verifying" && time - started > verificationLimit()) return "verification";
    if (!ready && phase == "Preparing" && time - preparingAt > uint64_t(metadata.preparationMs)) return "preparation";
    if (initialConsumerExpired(time)) return "initial-consumer";
    if (activeConsumer() && time - lastRequest > 2000) return "active-consumer";
    if (executing && time - dispatched > 2000) return "frame";
    return nullptr;
  }
  json elapsed(uint64_t time) const {
    return {{"verifiedFiles", verifiedFiles}, {"verifiedBytes", verifiedBytes},
      {"verificationMs", phase == "Verifying" ? time - started : verificationMs},
      {"preparationMs", phase == "Preparing" ? time - preparingAt : preparationMs},
      {"consumerMs", phase == "AwaitingPrerequisite" ? 0 : consumerSince ? time - (activeConsumer() ? lastRequest : consumerSince) : 0}, {"consumerAdmitted", connected},
      {"frameMs", executing ? time - dispatched : 0}, {"supervisorLaunchMs", supervisorLaunchMs},
      {"failurePhase", nullptr}, {"timeoutCause", nullptr}};
  }
  void failLocked(const char* text, const char* cause = nullptr, const std::string& detail = {}) {
    if (phase == "Failed" || !running) return;
    failureMeasurements = elapsed(now()); failureMeasurements["failurePhase"] = phase;
    failureMeasurements["timeoutCause"] = cause ? json(cause) : json(nullptr);
    verifying = false; ++launchGeneration; ready = false; phase = "Failed";
    reason = cause ? std::string("Mesh ") + cause + " timed out" : text; result.clear(); executing = false;
    // A failed run never shows a partly filled loading bar.
    preparationProgress = nullptr; preparationStep = nullptr;
    logLine("[mesh] Failed: " + reason + (detail.empty() ? "" : " (" + detail + ")"));
  }
  void fail(const char* text, const std::string& detail = {}) noexcept {
    try { std::lock_guard lock(mutex); if (!running) return; failLocked(text, timeoutCause(now()), detail); } catch (...) {}
    cv.notify_all(); if (job) TerminateJobObject(job, 4);
  }
  // Only a run that failed on its own fails the shared verified runtime. A stopped or retired run (page reload,
  // navigation, Stop) leaves it pending, so a prerequisite store keeps waiting for the next run's copy.
  void releaseRuntime() const { if (runtime && running && current()) runtime->fail(); }
  void launchStage(const char* stage) {
#ifdef PACKAGED_MESH_TESTING
    if (hooks.launchStage) hooks.launchStage(stage);
#endif
  }
  json state(bool drawing = false) const { return {{"runId", runId}, {"phase", visiblePhase()}, {"reason", reason.empty() ? json(nullptr) : json(reason)}, {"progress", ready ? json(nullptr) : preparationProgress}, {"step", ready ? json(nullptr) : preparationStep}, {"requestedGeneration", 1}, {"appliedGeneration", ready ? json(1) : json(nullptr)}, {"drawingGeneration", drawing && ready ? json(1) : json(nullptr)}, {"savedRevision", nullptr}, {"owner", manifest.value("owner", "")}, {"id", manifest.value("id", "")}}; }
  bool sendPacket(const json& j) { const auto b = packet(j); std::lock_guard lock(writer); return input && writeAll(input, b.data(), DWORD(b.size())); }
  bool identity(const json& j) const { return j.value("version", 0) == 2 && j.value("runId", "") == runId && j.value("settingsGeneration", 0) == 1 && j.value("owner", "") == manifest["owner"].get<std::string>() && j.value("id", "") == manifest["id"].get<std::string>() && j.value("settingsVersion", 0) == manifest["settingsVersion"]; }
  void readLoop() noexcept {
    try {
      while (running) {
        uint32_t h[3]; if (!readAll(output, h, 12)) break;
        if (h[0] != magic || h[1] > 16384 || h[1] < 2 || uint64_t(h[1]) + h[2] + 12 > maxPacket) throw std::runtime_error("Invalid mesh output");
        std::vector<char> bytes(12 + h[1] + h[2]); memcpy(bytes.data(), h, 12);
        if (!readAll(output, bytes.data() + 12, h[1] + h[2])) break;
        const json j = parseMeshControl(std::string(bytes.begin() + 12, bytes.begin() + 12 + h[1]));
        if (!running) return;
        std::lock_guard lock(mutex);
        if (phase == "Failed" || !running) return;
        if (const auto cause = timeoutCause(now())) { failLocked("", cause); throw std::runtime_error("Mesh deadline expired before output admission"); }
        const auto type = j.value("type", "");
        if (type == "ready" && !ready && phase == "Preparing" && !h[2]) {
          if (prerequisite && (!prerequisite->eligible() || j.value("prerequisite", json()) != prerequisiteEvidence)) throw std::runtime_error("Prerequisite snapshot was not consumed");
          if (modern() ? !identity(j) || j.value("settings", json()) != manifest["settings"] || j.value("capabilities", json()) != manifest["capabilities"] : j.value("version", 0) != 1) throw std::runtime_error("Mesh readiness mismatch");
          ready = true; phase = "Ready"; preparationMs = now() - preparingAt;
        } else if (type == "preparing" && !ready && modern() && identity(j) && !h[2]) {
          // Progress is deliberately not a deadline renewal. The page's loading state shows it, as in a panel run;
          // an undeclared or malformed report is not shown and does not fail the mesh.
          if (metadata.progress) {
            const auto value = j.contains("progress") ? j["progress"] : json(), step = j.contains("step") ? j["step"] : json();
            const bool validValue = value.is_null() || value.is_number() && std::isfinite(value.get<double>()) && value.get<double>() >= 0 && value.get<double>() <= 1;
            const bool validStep = step.is_null() || step.is_string() && (step == "runtime" || step == "assets" || step == "models" || step == "device" || step == "warming");
            if (validValue && validStep) processorProgress(value, step);
          }
#ifdef PACKAGED_MESH_TESTING
          if (hooks.progress) hooks.progress();
#endif
        } else if (type == "result" && ready && executing) {
          if (j.value("epoch", "") != frame.value("epoch", "") || j.value("sequence", -1LL) != frame.value("sequence", -1LL) || j.value("revision", -1LL) != frame.value("revision", -1LL)
            || modern() && (j.value("version", 0) != 2 || j.value("runId", "") != runId || j.value("settingsGeneration", 0) != 1)) throw std::runtime_error("Mesh result association mismatch");
          // Full geometry decoding/finite/index/topology checks also remain mandatory in the SDK.
          const auto meshes = j.at("meshes"); if (!meshes.is_array() || meshes.size() > 2) throw std::runtime_error("Invalid mesh geometry");
          size_t payload = 0; std::vector<int> ids;
          for (const auto& mesh : meshes) {
            const int id = mesh.at("id"); if (std::find(ids.begin(), ids.end(), id) != ids.end()) throw std::runtime_error("Duplicate mesh hand"); ids.push_back(id);
            bool found = false; for (auto& hand : frame["hands"]) if (hand["id"] == id) found = true;
            const auto vertices = mesh.at("vertices").get<int>(), indices = mesh.at("indices").get<int>();
            if (!found || vertices < 1 || vertices > 16384 || indices < 0 || indices > 98304 || indices % 3 || !mesh.at("normals").is_boolean() || !mesh.at("topology").is_string()) throw std::runtime_error("Invalid mesh geometry");
            const size_t floats = size_t(vertices) * 3 * (mesh["normals"].get<bool>() ? 2 : 1), length = floats * 4 + size_t(indices) * 4;
            if (payload + length > h[2]) throw std::runtime_error("Invalid mesh payload size");
            for (size_t i = 0; i < floats; ++i) { float f; memcpy(&f, bytes.data() + 12 + h[1] + payload + i * 4, 4); if (!std::isfinite(f)) throw std::runtime_error("Invalid mesh coordinate"); }
            for (int i = 0; i < indices; ++i) { uint32_t v; memcpy(&v, bytes.data() + 12 + h[1] + payload + floats * 4 + i * 4, 4); if (v >= uint32_t(vertices)) throw std::runtime_error("Invalid mesh index"); }
            payload += length;
          }
          if (payload != h[2]) throw std::runtime_error("Invalid mesh payload size");
          executing = false;
          // A replaced consumer can leave one old processor request in flight. Drain it,
          // but never attribute its geometry or drawing evidence to the replacement epoch.
          if (frame.value("epoch", "") == epoch && now() - dispatched <= executingMaxAgeMs) result = std::move(bytes);
          cv.notify_all();
        } else throw std::runtime_error("Mesh processor failed or sent invalid output");
      }
    } catch (...) { fail("Mesh processor output unavailable or invalid"); return; }
    if (running) fail("Mesh processor exited");
  }
  void reply(SOCKET s, int code, const std::string& body, const std::string& origin, const std::string& extra = "") {
    const auto header = "HTTP/1.1 " + std::to_string(code) + " OK\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Length: " + std::to_string(body.size()) + "\r\nAccess-Control-Allow-Origin: " + origin + "\r\nAccess-Control-Allow-Methods: POST, OPTIONS\r\nAccess-Control-Allow-Headers: authorization, content-type\r\nAccess-Control-Expose-Headers: x-app-mesh-state, x-app-mesh-status\r\n" + extra + "\r\n";
    socketWrite(s, header.data(), header.size()); socketWrite(s, body.data(), body.size());
  }
  void serve(SOCKET s) {
    std::string bytes; char buffer[4096]; size_t end;
    while ((end = bytes.find("\r\n\r\n")) == std::string::npos) { const int n = recv(s, buffer, sizeof(buffer), 0); if (n <= 0 || bytes.size() + n > 32768) return; bytes.append(buffer, n); }
    const auto first = bytes.substr(0, bytes.find("\r\n"));
    const bool connect = first == "POST /connect HTTP/1.1", frames = first == "POST /frame HTTP/1.1", preflight = first == "OPTIONS /connect HTTP/1.1" || first == "OPTIONS /frame HTTP/1.1";
    std::map<std::string, std::string> headers;
    for (size_t at = bytes.find("\r\n") + 2; at < end;) { const auto next = bytes.find("\r\n", at), colon = bytes.find(':', at); if (colon >= next) return; auto key = bytes.substr(at, colon - at), value = bytes.substr(colon + 1, next - colon - 1); std::transform(key.begin(), key.end(), key.begin(), [](unsigned char c) { return char(tolower(c)); }); while (!value.empty() && value.front() == ' ') value.erase(0, 1); if (headers.count(key)) return; headers[key] = value; at = next + 2; }
    const auto origin = headers["origin"];
    if (origin != "https://app.local") { reply(s, 403, "", "null"); return; }
    if (preflight) { reply(s, 204, "", origin, "Access-Control-Allow-Private-Network: true\r\n"); return; }
    size_t size = 0; try { size_t used; size = std::stoul(headers.at("content-length"), &used); if (used != headers.at("content-length").size() || size > 16384) return; } catch (...) { return; }
    auto body = bytes.substr(end + 4); if (body.size() > size) return;
    while (body.size() < size) { const int n = recv(s, buffer, int(std::min<size_t>(sizeof(buffer), size - body.size())), 0); if (n <= 0) return; body.append(buffer, n); }
    if ((!connect && !frames) || headers["authorization"] != "Bearer " + token) { reply(s, 403, "", origin); return; }
    const auto response = exchange(connect, parseMeshControl(body));
    const auto extra = connect ? std::string("Content-Type: application/json\r\n")
      : "x-app-mesh-state: " + response.state + "\r\nx-app-mesh-status: " + response.statusText
        + "\r\nContent-Type: application/octet-stream\r\n";
    reply(s, response.status, std::string(response.body.begin(), response.body.end()), origin, extra);
  }
  Response exchange(bool connect, const json& request) {
    std::unique_lock lock(mutex);
    if (!running || !current() || (bridgeMode && phase != "AwaitingPrerequisite" && initialConsumerExpired(now()))) return {403};
    if (!request.is_object() || request.dump().size() > 16384) return {400};
    if (connect) {
      if (!request.contains("epoch") || !request["epoch"].is_string()) return {409};
      const auto nextEpoch = request["epoch"].get<std::string>();
      if (nextEpoch.empty() || nextEpoch.size() > 80 || nextEpoch.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-") != std::string::npos) return {400};
      if (bridgeMode && connected && (nextEpoch != epoch || activeConsumer())) return {409};
      // Invalid negotiations must not retire the current page. Retired pages cannot
      // regain ownership by reconnecting, even with the otherwise valid run credential.
      if (modern() && request.value("protocolVersion", 0) != 2 || retiredEpochs.count(nextEpoch) || nextEpoch != epoch && retiredEpochs.size() >= 64) return {409};
      bool reportVerification = false;
      if (request.contains("stateCapabilities")) {
        const auto& caps = request["stateCapabilities"];
        if (!caps.is_array() || caps.size() > 1 || !caps.empty() && caps[0] != "verification-phase-v1") return {400};
        reportVerification = !caps.empty();
      }
      if (request.contains("thumbRestFrames") && request["thumbRestFrames"] != true) return {400};
      if (!bridgeMode || !connected) {
        if (connected && epoch != nextEpoch) retiredEpochs.insert(epoch);
        verificationState = modern() && reportVerification;
        jointFramesConsumer = false;
        if (modern() && request.contains("capabilities") && request["capabilities"].is_array())
          for (const auto& offered : request["capabilities"]) if (offered.is_string() && offered.get<std::string>() == "joint-frames-v1") jointFramesConsumer = true;
        thumbRestFramesConsumer = metadata.jointFrames && jointFramesConsumer && request.contains("thumbRestFrames");
        epoch = nextEpoch; connected = true; sequence = -1; lastRequest = now();
        result.clear(); deliveredAt = 0;
      }
      if (modern()) {
        // An older page does not know joint-frames-v1 and would reject the whole negotiation if it were answered.
        json answered = json::array();
        for (const auto& capability : manifest["capabilities"]) if (capability != "joint-frames-v1" || jointFramesConsumer) answered.push_back(capability);
        json hello{{"protocolVersion", 2}, {"capabilities", answered}, {"runId", runId}, {"settingsGeneration", 1}, {"stateCapabilities", verificationState ? json::array({"verification-phase-v1"}) : json::array()}, {"state", state()}};
        if (thumbRestFramesConsumer) hello["thumbRestFrames"] = true;
        const auto text = hello.dump(); return {200, "", "", std::vector<char>(text.begin(), text.end())};
      }
      return {204};
    }
    if (!validFrame(request) || !connected || request.value("epoch", "") != epoch || !request.contains("hands") || !request["hands"].is_array() || request["hands"].size() > 2 || request.value("sequence", -1LL) <= sequence
      || modern() && (request.value("version", 0) != 2 || request.value("runId", "") != runId || request.value("settingsGeneration", 0) != 1)) return {400};
    sequence = request["sequence"].get<int64_t>(); lastRequest = now();
    const auto allowanceMs = request.contains("maxAgeMs") ? request["maxAgeMs"].get<uint64_t>() : legacySourceAgeMs;
    const auto drawingSourceAt = deliveredAt, drawingAllowanceMs = std::min(allowanceMs, deliveredMaxAgeMs);
    const bool drawingRequested = ready && !request["hands"].empty() && drawingSourceAt && request.value("drawingGeneration", json()) == 1;
    result.clear();
    if (ready && !executing && !request["hands"].empty()) {
      frame = request; frame.erase("drawingStatus"); frame.erase("drawingGeneration"); frame.erase("maxAgeMs"); frame.erase("thumbRestFrames");
      for (auto& hand : frame["hands"]) {
        if (!metadata.observations) hand.erase("observations");
        if (!metadata.jointFrames || !jointFramesConsumer) hand.erase("jointFrames");
        if (!thumbRestFramesConsumer) hand.erase("thumbRestFrame");
      }
      executing = true; executingMaxAgeMs = allowanceMs; dispatched = now(); lock.unlock();
      const bool sent = sendPacket(frame); lock.lock();
      if (!sent) { lock.unlock(); fail("Mesh processor unavailable"); lock.lock(); }
      cv.wait_for(lock, std::chrono::milliseconds(allowanceMs), [&] { return !running || !executing; });
    }
    auto outputBytes = std::move(result); result.clear();
    if (!current()) return {403};
    if (!outputBytes.empty()) { deliveredAt = dispatched; deliveredMaxAgeMs = executingMaxAgeMs; }
    const bool drawing = drawingRequested && now() - drawingSourceAt <= drawingAllowanceMs;
    const auto stateJson = state(drawing).dump();
    const auto status = ready ? std::string("Skeleton fallback: mesh not current") : reason.empty() ? visiblePhase() : "Skeleton fallback: " + reason;
    return {outputBytes.empty() ? 204 : 200, stateJson, status, std::move(outputBytes)};
  }
  void serverLoop(SOCKET socket) noexcept {
    try {
      while (running) {
        const SOCKET s = accept(socket, nullptr, nullptr);
        if (s == INVALID_SOCKET) continue;
        client = s; DWORD timeout = 2000;
        setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<char*>(&timeout), sizeof(timeout));
        setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, reinterpret_cast<char*>(&timeout), sizeof(timeout));
        try { serve(s); } catch (...) { try { reply(s, 400, "", "https://app.local"); } catch (...) {} }
        client = INVALID_SOCKET; closesocket(s);
      }
    } catch (...) {
      const auto s = client.exchange(INVALID_SOCKET); if (s != INVALID_SOCKET) closesocket(s);
      fail("Mesh gateway unavailable");
    }
  }
  void watchLoop() noexcept {
    try {
      while (running) {
        Sleep(50); bool expired;
        {
          std::lock_guard lock(mutex); const auto time = now();
          if (prerequisite && ready && !prerequisite->eligible()) {
            expired = true; failLocked("Prerequisite snapshot unavailable");
          } else {
            const auto cause = timeoutCause(time); expired = cause != nullptr || !current();
            if (expired) failLocked("Mesh page retired", cause);
          }
        }
        if (expired) {
          cv.notify_all(); if (job) TerminateJobObject(job, 4);
          if (verificationThread) CancelSynchronousIo(verificationThread);
          break;
        }
      }
    } catch (...) { fail("Mesh watchdog unavailable"); }
  }
  // Copies a hard-linked install into the runtime user's app data folder, keyed by the manifest bytes, and returns the
  // published copy as a plain path. Only the copy is executed, after the unchanged single-link verification.
  std::filesystem::path privateCopy(const std::filesystem::path& root, const std::function<bool()>& active,
      const std::function<void(const std::filesystem::path&)>& membership, const std::function<void(const std::filesystem::path&)>& verify) {
    namespace fs = std::filesystem;
    if (privateRoot.empty()) throw std::runtime_error("Linked mesh runtime without a private copy folder");
    extraVerificationMs = copyAllowance();
    // The host copies and verifies through \\?\ paths; the processor gets plain paths, so every file of the
    // published copy must fit MAX_PATH without long-path support (checked before anything is copied).
    const auto plainBase = fs::path(privateRoot).lexically_normal().make_preferred() / L"mesh";
    const auto base = extendedPath(plainBase);
    for (const auto& dir : {base.parent_path(), base}) {
      CreateDirectoryW(dir.c_str(), nullptr);
      const auto attributes = GetFileAttributesW(dir.c_str());
      if (attributes == INVALID_FILE_ATTRIBUTES || !(attributes & FILE_ATTRIBUTE_DIRECTORY) || attributes & FILE_ATTRIBUTE_REPARSE_POINT) throw std::runtime_error("Unsafe private mesh folder");
    }
    auto key = plainBase.wstring(); std::transform(key.begin(), key.end(), key.begin(), [](wchar_t c) { return wchar_t(towlower(c)); });
    struct Lock { HANDLE h = nullptr; bool owned = false; ~Lock() { if (owned) ReleaseMutex(h); if (h) CloseHandle(h); } } lock{CreateMutexW(nullptr, FALSE, (L"Local\\app-mesh-copy-" + wide(sha256Hex(utf8(key)).substr(0, 32))).c_str())};
    if (!lock.h) throw std::runtime_error("Private mesh copy lock unavailable");
    while (!lock.owned) {
      const auto wait = WaitForSingleObject(lock.h, 100);
      if (wait == WAIT_OBJECT_0 || wait == WAIT_ABANDONED) lock.owned = true;
      else if (wait != WAIT_TIMEOUT) throw std::runtime_error("Private mesh copy lock unavailable");
      else if (!active()) throw std::runtime_error("Mesh private copy cancelled or timed out");
    }
    // A short key keeps paths short; the copy's own mesh.json must still equal the manifest bytes exactly.
    const auto generation = sha256Hex(manifestBytes).substr(0, 16);
    const auto plainTarget = plainBase / wide(generation), target = base / wide(generation), failed = base / wide(generation + ".failed");
    const auto retire = [&](const fs::path& dir) { const auto aside = base / wide(".retired-" + randomId().substr(0, 16)); if (MoveFileExW(dir.c_str(), aside.c_str(), 0)) removeTree(aside); };
    const auto isKey = [](const std::string& name) { return (name.size() == 16 || name.size() == 64) && name.find_first_not_of("0123456789abcdef") == std::string::npos; };
    {
      // Leftover work and other generations. A generation still running elsewhere cannot be renamed and stays.
      std::vector<fs::path> entries; std::error_code error;
      for (fs::directory_iterator it(base, error), end; !error && it != end; it.increment(error)) entries.push_back(it->path());
      for (const auto& entry : entries) {
        const auto name = utf8(entry.filename().wstring());
        if (name == generation || name == generation + ".failed") continue;
        if (name.rfind(".work-", 0) == 0 || name.rfind(".retired-", 0) == 0) removeTree(entry);
        else if (name.size() == 23 && name.substr(16) == ".failed" && isKey(name.substr(0, 16))) DeleteFileW(entry.c_str());
        else if (isKey(name)) retire(entry);
      }
    }
    // A copy of these exact inputs that failed verification once is not made again on every start.
    if (GetFileAttributesW(failed.c_str()) != INVALID_FILE_ATTRIBUTES)
      throw std::runtime_error("Private mesh copy of this package failed verification before; not copying again until the package changes");
    const auto supervisorName = std::string("mesh-supervisor.exe");
    size_t longest = plainTarget.wstring().size() + 1 + supervisorName.size(); std::string deepest = supervisorName;
    for (const auto& f : manifest["files"]) {
      const auto name = f.at("file").get<std::string>();
      const auto length = plainTarget.wstring().size() + 1 + (L"hand-mesh\\" + wide(name)).size();
      if (length > longest) { longest = length; deepest = "hand-mesh/" + name; }
    }
    if (longest > maxRunPath) throw std::runtime_error("Private mesh copy path too long: " + std::to_string(longest) + " characters for " + deepest + " (limit " + std::to_string(maxRunPath) + ")");
    const auto sameManifest = [&] {
      std::ifstream in(target / L"hand-mesh" / L"mesh.json", std::ios::binary);
      const std::string bytes((std::istreambuf_iterator<char>(in)), {});
      if (bytes != manifestBytes) throw std::runtime_error("Private mesh copy belongs to other inputs");
    };
    const bool archive = metadata.archive;
    if (GetFileAttributesW(target.c_str()) != INVALID_FILE_ATTRIBUTES) {
      // An archived runtime is never read again once its verified copy exists; the bar shows the copy's verification.
      if (archive) {
        // Sized by the bytes the reuse check hashes: the copy's runtime files and its supervisor.
        uint64_t hashed = 0; std::error_code error;
        for (const auto& f : manifest["files"]) { const auto size = fs::file_size(target / L"hand-mesh" / wide(f.at("file").get<std::string>()), error); if (!error) hashed += size; }
        if (const auto size = fs::file_size(target / L"mesh-supervisor.exe", error); !error) hashed += size;
        progressBegin(reuseShare, 0, 1, hashed);
      }
      try { sameManifest(); verify(target); if (archive) progressEnd(); logLine("[mesh] Private copy reused: " + generation); return plainTarget; }
      catch (const std::exception&) {
        if (!active()) throw;
        logLine("[mesh] Private copy failed verification (" + currentCause() + "); rebuilding");
        retire(target);
        if (GetFileAttributesW(target.c_str()) != INVALID_FILE_ATTRIBUTES) throw std::runtime_error("Private mesh copy changed and in use");
      }
    }
#ifdef PACKAGED_MESH_TESTING
    if (hooks.launchStage) hooks.launchStage("copy");
#endif
    const auto began = GetTickCount64();
    uint64_t total = fs::file_size(contained(root, "mesh-supervisor.exe")), copied = 0; size_t files = 0;
    fs::path source;
    // Archive mode: the one runtime file and its checked central directory. Every member must be exactly one inventory file.
    struct ArchiveFile { HANDLE h = INVALID_HANDLE_VALUE; ~ArchiveFile() { if (h != INVALID_HANDLE_VALUE) CloseHandle(h); } } archiveFile;
    std::vector<ArchiveMember> members; std::vector<unsigned char> directory; uint64_t archiveSize = 0;
    std::unordered_map<std::string, std::string> expectedHashes;
    if (archive) {
      archiveFile.h = CreateFileW(contained(root, "hand-mesh/runtime.zip").c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, nullptr);
      BY_HANDLE_FILE_INFORMATION info{}; LARGE_INTEGER length{};
      if (archiveFile.h == INVALID_HANDLE_VALUE || !GetFileInformationByHandle(archiveFile.h, &info) || info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)
        || !GetFileSizeEx(archiveFile.h, &length)) throw std::runtime_error("Missing mesh runtime file: hand-mesh/runtime.zip");
      archiveSize = uint64_t(length.QuadPart);
      if (archiveSize != manifest["archive"]["size"].get<uint64_t>()) throw std::runtime_error("Mesh archive changed: size");
      members = archiveDirectory(archiveFile.h, archiveSize, directory);
      for (const auto& f : manifest["files"]) expectedHashes.emplace(f.at("file").get<std::string>(), f.at("sha256").get<std::string>());
      if (members.size() != expectedHashes.size()) malformedArchive("member set differs from the inventory");
      for (const auto& member : members) { if (!expectedHashes.count(member.name)) malformedArchive("member set differs from the inventory"); total += member.size; }
    } else {
      source = contained(root, "hand-mesh");
      membership(source);
      for (const auto& f : manifest["files"]) total += fs::file_size(contained(source, f.at("file").get<std::string>()));
    }
    {
      uint64_t available = 0;
#ifdef PACKAGED_MESH_TESTING
      if (hooks.freeBytes) available = hooks.freeBytes(); else
#endif
      { ULARGE_INTEGER free{}; if (!GetDiskFreeSpaceExW((plainBase.wstring() + L"\\").c_str(), &free, nullptr, nullptr)) throw std::runtime_error("Private mesh copy volume unavailable"); available = free.QuadPart; }
      const uint64_t need = total + (uint64_t(256) << 20);
      if (available < need) throw std::runtime_error("Not enough disk space for the mesh runtime: need " + std::to_string(need >> 20) + " MB, free " + std::to_string(available >> 20) + " MB");
    }
    if (archive) logLine("[mesh] Unpacking runtime archive: " + generation + ", " + std::to_string(members.size()) + " files, " + std::to_string(total) + " bytes");
    // Copy or unpack fills the runtime share of the page loading bar (half of it for an archive, whose copy is then
    // verified); no deadline grows.
    progressBegin(archive ? archiveShare : copyShare, 0, archive ? 0.5 : 1, total);
    const auto work = base / wide(".work-" + randomId().substr(0, 16));
    const auto copyFile = [&](const fs::path& from, const fs::path& to, const std::string& expected, const std::string& label) {
      fs::create_directories(to.parent_path());
      HANDLE out = CreateFileW(to.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr);
      if (out == INVALID_HANDLE_VALUE) throw std::runtime_error("Private mesh copy unavailable: " + label);
      uint64_t bytes = 0; std::string actual;
      try { actual = hashFile(from, active, bytes, out); }
      catch (const std::runtime_error& e) { CloseHandle(out); throw std::runtime_error(std::string(e.what()) + ": " + label); }
      CloseHandle(out);
      if (actual != expected) throw std::runtime_error("Mesh runtime changed: " + label);
      copied += bytes; ++files; progressAdd(bytes);
    };
    // One sequential pass over the archive: its SHA-256, each local header, each member's CRC-32 and SHA-256, and the
    // trailing directory bytes against those parsed before. Members are written as new files below the work folder.
    const auto unpack = [&] {
      Sha256 whole; std::vector<unsigned char> buffer(1 << 20); uint64_t position = 0;
      const auto next = [&](unsigned char* out, size_t n) { if (n && !readAt(archiveFile.h, position, out, DWORD(n))) malformedArchive("truncated"); whole.update(out, n); position += n; };
      for (const auto& member : members) {
        if (!active()) throw std::runtime_error("Mesh private copy cancelled or timed out");
        const auto label = "hand-mesh/" + member.name;
        unsigned char header[30]; next(header, 30);
        std::string name(member.name.size(), '\0'); next(reinterpret_cast<unsigned char*>(name.data()), name.size());
        if (le32(header) != 0x04034b50 || le16(header + 6) != 0x0800 || le16(header + 8) || le32(header + 14) != member.crc || le32(header + 18) != member.size
          || le32(header + 22) != member.size || le16(header + 26) != member.name.size() || le16(header + 28) || name != member.name) malformedArchive("local header of " + label);
        const auto to = work / L"hand-mesh" / fs::path(wide(member.name)).make_preferred();
        fs::create_directories(to.parent_path());
        HANDLE out = CreateFileW(to.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (out == INVALID_HANDLE_VALUE) throw std::runtime_error("Private mesh copy unavailable: " + label);
        Sha256 one; uint32_t crc = 0;
        try {
          for (uint64_t left = member.size; left;) {
            if (!active()) throw std::runtime_error("Mesh private copy cancelled or timed out");
            const auto n = size_t(std::min<uint64_t>(left, buffer.size()));
            next(buffer.data(), n); one.update(buffer.data(), n); crc = crc32(crc, buffer.data(), n);
            if (!writeAll(out, buffer.data(), DWORD(n))) throw std::runtime_error("Private mesh copy unavailable: " + label);
            left -= n; progressAdd(n);
          }
        } catch (...) { CloseHandle(out); throw; }
        CloseHandle(out);
        if (crc != member.crc) malformedArchive("CRC of " + label);
        if (one.finish() != expectedHashes.at(member.name)) throw std::runtime_error("Mesh archive changed: " + label);
        copied += member.size; ++files;
      }
      std::vector<unsigned char> tail(size_t(archiveSize - position)); next(tail.data(), tail.size());
      if (tail != directory) malformedArchive("directory changed while read");
      if (whole.finish() != manifest["archive"]["sha256"].get<std::string>()) throw std::runtime_error("Mesh archive changed");
    };
    try {
      if (!CreateDirectoryW(work.c_str(), nullptr)) throw std::runtime_error("Private mesh copy unavailable");
      if (archive) { CreateDirectoryW((work / L"hand-mesh").c_str(), nullptr); unpack(); launchStage("unpacked"); }
      else for (const auto& f : manifest["files"]) {
        const auto name = f.at("file").get<std::string>();
        copyFile(contained(source, name), work / L"hand-mesh" / fs::path(wide(name)).make_preferred(), f.at("sha256").get<std::string>(), "hand-mesh/" + name);
      }
      copyFile(contained(root, "mesh-supervisor.exe"), work / L"mesh-supervisor.exe", manifest.at("supervisorSha256").get<std::string>(), "mesh-supervisor.exe");
      { std::ofstream out(work / L"hand-mesh" / L"mesh.json", std::ios::binary); out.write(manifestBytes.data(), std::streamsize(manifestBytes.size())); if (!out) throw std::runtime_error("Private mesh copy unavailable: hand-mesh/mesh.json"); }
      // Publication is one same-volume rename; a crash leaves only a work folder, removed on a later start.
      if (!MoveFileExW(work.c_str(), target.c_str(), 0)) throw std::runtime_error("Private mesh copy could not be published");
    } catch (...) { removeTree(work); throw; }
    logLine("[mesh] Private copy made: " + generation + ", " + std::to_string(files) + " files, " + std::to_string(copied) + " bytes, longest path " + std::to_string(longest) + ", " + std::to_string(GetTickCount64() - began) + " ms" + (archive ? ", from archive" : ""));
    if (archive) progressBegin(archiveShare, 0.5, 0.5, total);
#ifdef PACKAGED_MESH_TESTING
    if (hooks.launchStage) hooks.launchStage("published");
#endif
    try { sameManifest(); verify(target); }
    catch (...) {
      if (active()) {
        // Record the failed inputs so later starts fail at once instead of copying the whole runtime again.
        HANDLE marker = CreateFileW(failed.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (marker != INVALID_HANDLE_VALUE) CloseHandle(marker);
        retire(target);
      }
      throw;
    }
    progressEnd();
    if (archive) logLine("[mesh] Archive unpacked and verified in " + std::to_string(GetTickCount64() - began) + " ms");
    return plainTarget;
  }
};
PackagedMesh::PackagedMesh() : p(std::make_unique<Impl>()) {}
#ifdef PACKAGED_MESH_TESTING
PackagedMesh::PackagedMesh(TestHooks hooks) : PackagedMesh() { p->hooks = std::move(hooks); }
void* PackagedMesh::jobForTest() const { return p->job; }
#endif
nlohmann::json PackagedMesh::measurements() const {
  std::lock_guard lock(p->mutex);
  return p->failureMeasurements.is_null() ? p->elapsed(p->now()) : p->failureMeasurements;
}
PackagedMesh::~PackagedMesh() { stop(); }
std::string PackagedMesh::status() const { std::lock_guard lock(p->mutex); return p->reason.empty() ? p->phase : "Skeleton fallback: " + p->reason; }
json PackagedMesh::start(const std::wstring& root, const json& selection, PrerequisiteFactory factory) { return startImpl(root, selection, false, {}, std::move(factory)); }
bool PackagedMesh::startBridge(const std::wstring& root, const json& selection, std::function<bool()> admitted, PrerequisiteFactory factory) {
  if (!admitted) return false;
  return !startImpl(root, selection, true, std::move(admitted), std::move(factory)).is_null();
}
PackagedMesh::Response PackagedMesh::exchange(const std::string& route, const json& request) {
  if (!p->bridgeMode || (route != "/connect" && route != "/frame")) return {403};
  try { return p->exchange(route == "/connect", request); } catch (...) { return {400}; }
}
json PackagedMesh::startImpl(const std::wstring& root, const json& selection, bool bridge, std::function<bool()> admitted, PrerequisiteFactory prerequisiteFactory) {
  try {
    p->bridgeMode = bridge; p->admitted = std::move(admitted);
    if (!p->current()) return nullptr;
    if (p->running || p->job || !p->runId.empty() || selection.value("version", 0) != 1 || selection.value("manifest", "") != "hand-mesh/mesh.json") throw std::runtime_error("Invalid packaged mesh selection");
    const auto meshRoot = contained(root, "hand-mesh"), manifestPath = contained(root, "hand-mesh/mesh.json");
    if (std::filesystem::file_size(manifestPath) > 8 * 1024 * 1024) throw std::runtime_error("Mesh manifest too large");
    std::ifstream input(manifestPath, std::ios::binary); p->manifestBytes.assign(std::istreambuf_iterator<char>(input), {});
    p->manifest = json::parse(p->manifestBytes); const auto& m = p->manifest;
    p->metadata = manifestMetadata(m);
    if (m.contains("prerequisite")) {
      if (!prerequisiteFactory) throw std::runtime_error("Prerequisite consumer unavailable");
      p->prerequisite = prerequisiteFactory(meshRoot.wstring(), m);
      if (!p->prerequisite) throw std::runtime_error("Prerequisite consumer unavailable");
    }
    p->token = randomId(); p->runId = randomId();
    p->job = CreateJobObjectW(nullptr, nullptr); JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{}; limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    if (!p->job || !SetInformationJobObject(p->job, JobObjectExtendedLimitInformation, &limits, sizeof(limits))) throw std::runtime_error("Mesh containment unavailable");
    sockaddr_in address{};
    if (!bridge) {
    WSADATA wsa; if (WSAStartup(MAKEWORD(2, 2), &wsa)) throw std::runtime_error("Mesh socket unavailable"); p->sockets = true;
    p->listener = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP); address.sin_family = AF_INET; address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (bind(p->listener, reinterpret_cast<sockaddr*>(&address), sizeof(address)) || listen(p->listener, 4)) throw std::runtime_error("Mesh socket unavailable");
    int addressSize = sizeof(address); getsockname(p->listener, reinterpret_cast<sockaddr*>(&address), &addressSize);
    }
    p->running = true; p->verifying = true; p->phase = "Verifying"; p->started = p->now(); p->consumerSince = p->started;
    // Hashing large immutable runtimes and all processor preparation stay off the host/input thread.
    p->prepare = std::thread([this, root, meshRoot]() noexcept { try {
    const auto& m = p->manifest;
#ifdef PACKAGED_MESH_TESTING
    if (p->hooks.beforeVerify) p->hooks.beforeVerify(p->verifying);
#endif
    const auto active = [this] { return p->verificationCurrent(); };
    const auto checkedHash = [&](const std::filesystem::path& file) {
      uint64_t bytes = 0;
      const auto hash = hashFile(file, active, bytes);
      { std::lock_guard lock(p->mutex); ++p->verifiedFiles; p->verifiedBytes += bytes; }
      p->progressAdd(bytes);
      return hash;
    };
    std::unordered_set<std::string> names;
    names.reserve(m["files"].size());
    for (const auto& f : m["files"]) if (!names.insert(f.at("file").get<std::string>()).second) throw std::runtime_error("Mesh runtime changed");
    if (!names.count(m.at("program").get<std::string>())) throw std::runtime_error("Mesh launch program not inventoried");
    const auto membership = [&](const std::filesystem::path& tree) {
      size_t entries = 0;
      for (const auto& entry : std::filesystem::recursive_directory_iterator(tree)) {
        if (++entries > 32768 * 8) throw std::runtime_error("Mesh runtime tree exceeds entry limit");
        const auto name = utf8(entry.path().lexically_relative(tree).generic_wstring());
        if (!active()) throw std::runtime_error("Mesh verification cancelled or timed out");
        contained(tree, name);
        if (!entry.is_directory() && name != "mesh.json" && !names.count(name)) throw std::runtime_error("Unexpected mesh runtime file: hand-mesh/" + name);
      }
    };
    // The tree that runs: exact single-link membership and SHA-256 of every file and the supervisor.
    const auto verifyTree = [&](const std::filesystem::path& base) {
      const auto tree = contained(base, "hand-mesh");
      const auto named = [&](const std::filesystem::path& file, const std::string& label) {
        try { return checkedHash(file); }
        catch (const LinkedRuntime& e) { throw LinkedRuntime(std::string(e.what()) + ": " + label); }
        catch (const std::filesystem::filesystem_error&) { throw; }
        catch (const std::runtime_error& e) { throw std::runtime_error(std::string(e.what()) + ": " + label); }
      };
      for (const auto& f : m["files"]) {
        const auto name = f.at("file").get<std::string>();
        if (named(contained(tree, name), "hand-mesh/" + name) != f.at("sha256").get<std::string>()) throw std::runtime_error("Mesh runtime changed: hand-mesh/" + name);
      }
      membership(tree);
      if (named(contained(base, "mesh-supervisor.exe"), "mesh-supervisor.exe") != m.at("supervisorSha256").get<std::string>()) throw std::runtime_error("Mesh supervisor changed");
    };
    std::filesystem::path runRoot = root;
    if (p->metadata.archive) {
      // The install carries mesh.json and one archive only; nothing runs from it. The archive may be hard-linked.
      const auto tree = contained(root, "hand-mesh");
      for (const auto& entry : std::filesystem::directory_iterator(tree)) {
        const auto name = utf8(entry.path().filename().wstring());
        if ((name != "mesh.json" && name != "runtime.zip") || entry.is_directory()) throw std::runtime_error("Unexpected mesh runtime file: hand-mesh/" + name);
        contained(tree, name);
      }
      p->logLine("[mesh] Install carries the runtime as one archive; using a private verified copy");
      runRoot = p->privateCopy(root, active, membership, verifyTree);
    } else try { verifyTree(runRoot); }
    catch (const LinkedRuntime& e) {
      if (!active()) throw;
      p->logLine(std::string("[mesh] Install shares runtime files through hard links (") + e.what() + "); using a private verified copy");
      runRoot = p->privateCopy(root, active, membership, verifyTree);
    }
    // A prerequisite store of an archived runtime reads the runtime files from here, before the snapshot below is awaited.
    if (p->runtime) p->runtime->publish(runRoot);
    const auto runMesh = contained(runRoot, "hand-mesh");
    const auto program = contained(runMesh, m.at("program")), cwd = m.value("cwd", ".") == "." ? runMesh : contained(runMesh, m.at("cwd"));
    const auto supervisor = contained(runRoot, "mesh-supervisor.exe");
    // Reserve under the short fence; OS creation and bootstrap never hold it.
    // Stop retains the job until prepare joins, including a cancelled late create.
    std::unique_lock phaseLock(p->mutex);
    if (!active() || p->phase != "Verifying") return;
    p->verifying = false; p->verificationMs = p->now() - p->started;
    if (p->prerequisite) {
      p->phase = "AwaitingPrerequisite";
      phaseLock.unlock();
      const auto evidence = p->prerequisite->awaitSnapshot(p->running);
      phaseLock.lock();
      if (!p->running || !p->current() || p->phase != "AwaitingPrerequisite" || evidence.is_null() || !p->prerequisite->eligible()) return;
      p->prerequisiteEvidence = evidence; p->consumerSince = p->now();
    }
    p->phase = "Preparing"; p->preparingAt = p->now();
    const auto generation = ++p->launchGeneration;
    phaseLock.unlock();
    LaunchHandles launch;
    p->launchStage("reserved");
    SECURITY_ATTRIBUTES security{sizeof(security), nullptr, TRUE}; HANDLE handles[3]{};
    bool ok = CreatePipe(&handles[0], &launch.input, &security, 65536) && CreatePipe(&launch.output, &handles[1], &security, 65536);
    if (launch.input) SetHandleInformation(launch.input, HANDLE_FLAG_INHERIT, 0); if (launch.output) SetHandleInformation(launch.output, HANDLE_FLAG_INHERIT, 0);
    handles[2] = CreateFileW(L"NUL", GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE, &security, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    STARTUPINFOEXW si{}; si.StartupInfo.cb = sizeof(si); si.StartupInfo.dwFlags = STARTF_USESTDHANDLES; si.StartupInfo.hStdInput = handles[0]; si.StartupInfo.hStdOutput = handles[1]; si.StartupInfo.hStdError = handles[2];
    SIZE_T length = 0; InitializeProcThreadAttributeList(nullptr, 2, 0, &length); std::vector<char> storage(length); si.lpAttributeList = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(storage.data());
    const bool initialized = InitializeProcThreadAttributeList(si.lpAttributeList, 2, 0, &length) != 0;
    ok = ok && initialized && UpdateProcThreadAttribute(si.lpAttributeList, 0, PROC_THREAD_ATTRIBUTE_HANDLE_LIST, handles, sizeof(handles), nullptr, nullptr) && UpdateProcThreadAttribute(si.lpAttributeList, 0, PROC_THREAD_ATTRIBUTE_JOB_LIST, &p->job, sizeof(p->job), nullptr, nullptr);
    std::wstring command = L"\"" + supervisor.wstring() + L"\"";
    const auto spawnBegan = GetTickCount64();
    if (ok) ok = CreateProcessW(supervisor.c_str(), command.data(), nullptr, nullptr, TRUE, CREATE_SUSPENDED | CREATE_NO_WINDOW | EXTENDED_STARTUPINFO_PRESENT, nullptr, runRoot.c_str(), &si.StartupInfo, &launch.process) != 0;
    { std::lock_guard lock(p->mutex); p->supervisorLaunchMs = GetTickCount64() - spawnBegan; }
    if (initialized) DeleteProcThreadAttributeList(si.lpAttributeList); for (auto h : handles) if (h && h != INVALID_HANDLE_VALUE) CloseHandle(h);
    BOOL inJob = FALSE;
    if (!ok || !IsProcessInJob(launch.process.hProcess, p->job, &inJob) || !inJob) throw std::runtime_error("Mesh supervisor could not start contained");
    p->launchStage("created");
    phaseLock.lock();
    if (!p->running || !p->current() || p->phase != "Preparing" || generation != p->launchGeneration) { phaseLock.unlock(); return; }
    if (const auto cause = p->timeoutCause(p->now())) { p->failLocked("", cause); phaseLock.unlock(); p->fail(""); return; }
    // Publication/resume linearizes against retirement. Only nonblocking work here.
    if (ResumeThread(launch.process.hThread) == DWORD(-1)) { phaseLock.unlock(); throw std::runtime_error("Mesh supervisor resume unavailable"); }
    p->child = launch.process.hProcess; launch.process.hProcess = nullptr;
    p->input = launch.input; launch.input = nullptr; p->output = launch.output; launch.output = nullptr;
    phaseLock.unlock();
    p->launchStage("resumed");
    std::vector<char> bootstrap; auto number = [&](uint32_t n) { const auto at = bootstrap.size(); bootstrap.resize(at + 4); memcpy(bootstrap.data() + at, &n, 4); }; auto text = [&](const std::string& s) { number(uint32_t(s.size())); bootstrap.insert(bootstrap.end(), s.begin(), s.end()); };
    number(GetCurrentProcessId()); number(uint32_t(m["args"].size())); text("Local\\mesh-" + p->runId); text(utf8(cwd.wstring())); text(utf8(program.wstring())); for (auto& arg : m["args"]) text(arg.get<std::string>());
    p->launchStage("bootstrap");
    const auto size = uint32_t(bootstrap.size()); if (!writeAll(p->input, &size, 4) || !writeAll(p->input, bootstrap.data(), size)) throw std::runtime_error("Mesh bootstrap unavailable");
    if (!p->running) return;
    p->reader = std::thread([this]() noexcept { p->readLoop(); });
    json start{{"type", "start"}, {"version", m["protocolVersion"]}, {"owner", m["owner"]}, {"id", m["id"]}, {"settingsVersion", m["settingsVersion"]}, {"settings", m["settings"]}, {"ownerLoss", "exit-on-stdin-end"}, {"limits", {{"hands", 2}, {"vertices", 16384}, {"triangles", 32768}, {"bytes", maxPacket}}}};
    if (p->prerequisite) start["prerequisite"] = p->prerequisiteEvidence;
    if (p->modern()) { start["runId"] = p->runId; start["settingsGeneration"] = 1; start["savedRevision"] = nullptr; start["capabilities"] = m["capabilities"]; }
    if (!p->sendPacket(start)) throw std::runtime_error("Mesh start unavailable");
    } catch (const std::exception&) { p->releaseRuntime(); p->fail("Packaged mesh runtime missing, unsafe or changed", currentCause()); }
    catch (...) { p->releaseRuntime(); p->fail("Packaged mesh runtime missing, unsafe or changed"); } });
    // Keep an independent handle until the watchdog joins; std::thread::join closes
    // its own handle and must not race the watchdog's cancellation request.
    if (!DuplicateHandle(GetCurrentProcess(), p->prepare.native_handle(), GetCurrentProcess(), &p->verificationThread, 0, FALSE, DUPLICATE_SAME_ACCESS)) throw std::runtime_error("Mesh verification cancellation unavailable");
    if (!bridge) p->server = std::thread([this, listener = p->listener]() noexcept { p->serverLoop(listener); });
    p->watch = std::thread([this]() noexcept { p->watchLoop(); });
    if (bridge) return {{"version", 1}, {"transport", "page"}};
    return {{"version", 1}, {"url", "http://127.0.0.1:" + std::to_string(ntohs(address.sin_port))}, {"token", p->token}};
  } catch (const std::exception&) { return refused(currentCause()); }
  catch (...) { return refused({}); }
}
json PackagedMesh::refused(const std::string& detail) {
  if (p->runtime) p->runtime->fail();
  stop(); std::lock_guard lock(p->mutex); p->phase = "Failed"; p->reason = "Packaged mesh runtime missing, unsafe or changed";
  p->logLine("[mesh] Failed: " + p->reason + (detail.empty() ? "" : " (" + detail + ")")); return nullptr;
}
void PackagedMesh::configure(std::wstring privateRoot, std::function<void(const std::string&)> log) {
  p->privateRoot = std::move(privateRoot); p->log = std::move(log);
}
void PackagedMesh::shareRuntime(std::shared_ptr<VerifiedRuntime> runtime) { p->runtime = std::move(runtime); }
bool PackagedMesh::stop() {
  bool starting;
  { std::lock_guard lock(p->mutex); starting = !p->ready; p->running = false; p->verifying = false; p->ready = false; ++p->launchGeneration; p->phase = "Stopping"; }
  p->cv.notify_all(); p->launchStage("retired");
  if (p->prerequisite) p->prerequisite->stop();
  // Interrupt a bootstrap write before joining prepare; keep the job handle alive.
  if (starting && p->job) TerminateJobObject(p->job, 4);
  if (p->verificationThread) CancelSynchronousIo(p->verificationThread);
  else if (p->prepare.joinable()) CancelSynchronousIo(p->prepare.native_handle());
  if (p->listener != INVALID_SOCKET) { closesocket(p->listener); p->listener = INVALID_SOCKET; }
  const SOCKET client = p->client; if (client != INVALID_SOCKET) shutdown(client, SD_BOTH);
  if (p->prepare.joinable()) p->prepare.join();
  if (p->server.joinable()) p->server.join(); if (p->watch.joinable()) p->watch.join();
  if (p->verificationThread) { CloseHandle(p->verificationThread); p->verificationThread = nullptr; }
  if (p->input) { try { p->sendPacket({{"type", "stop"}}); } catch (...) { p->fail("Mesh stop unavailable"); } CloseHandle(p->input); p->input = nullptr; }
  if (p->child && WaitForSingleObject(p->child, 7500) != WAIT_OBJECT_0 && p->job) TerminateJobObject(p->job, 4);
  if (p->job) { TerminateJobObject(p->job, 4); const auto end = GetTickCount64() + 5000; while (!empty(p->job) && GetTickCount64() < end) Sleep(10); }
  const bool joined = !p->job || empty(p->job);
  if (p->reader.joinable()) { CancelSynchronousIo(p->reader.native_handle()); p->reader.join(); }
  if (p->output) { CloseHandle(p->output); p->output = nullptr; } if (p->child) { CloseHandle(p->child); p->child = nullptr; }
  if (joined && p->job) { CloseHandle(p->job); p->job = nullptr; }
  if (p->sockets) { WSACleanup(); p->sockets = false; }
  std::lock_guard lock(p->mutex); p->ready = false; p->phase = joined ? "Stopped" : "Failed"; if (!joined) p->reason = "Mesh cleanup not verified"; return joined;
}
