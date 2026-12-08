#pragma once
#include <windows.h>
#include <atomic>
#include <filesystem>
#include <functional>
#include <map>
#include <memory>
#include <string>
#include <stdexcept>
#include <vector>
#include "json_util.h"

// Native-only authority. Nothing in this API is exposed to application content.
namespace prerequisite {
using Json = nlohmann::json;
using Bytes = std::vector<unsigned char>;
using Files = std::map<std::string, Bytes>;
inline constexpr size_t runtimeFileLimit = 32768;
inline constexpr size_t relativePathLimit = 240;
struct Error : std::runtime_error {
  explicit Error(const char* code) : std::runtime_error(code) {}
};
struct Handle {
  HANDLE value = INVALID_HANDLE_VALUE;
  Handle() = default;
  explicit Handle(HANDLE h) : value(h) {}
  ~Handle() { reset(); }
  Handle(const Handle&) = delete;
  Handle& operator=(const Handle&) = delete;
  Handle(Handle&& h) noexcept : value(h.value) { h.value = INVALID_HANDLE_VALUE; }
  Handle& operator=(Handle&& h) noexcept {
    if (this != &h) {
      reset();
      value = h.value;
      h.value = INVALID_HANDLE_VALUE;
    }
    return *this;
  }
  void reset(HANDLE h = INVALID_HANDLE_VALUE) {
    if (value && value != INVALID_HANDLE_VALUE) CloseHandle(value);
    value = h;
  }
  explicit operator bool() const { return value && value != INVALID_HANDLE_VALUE; }
};
std::wstring wide(const std::string&);
std::string utf8(const std::wstring&);
std::string randomId();
std::string userSid();
std::string hash(const Bytes&);
bool safePath(const std::string&, bool dot = false);
std::vector<Handle> pinDirectories(const std::filesystem::path&);
Bytes readFile(const std::filesystem::path&, uint64_t ceiling);
void writeFile(const std::filesystem::path&, const Bytes&);
Json inventory(const Files&);
// Throws for unknown fields, missing keys and mismatched types. Reused for wire frames.
void keys(const Json&, std::initializer_list<const char*> allowed,
          std::initializer_list<const char*> required = {});
Json declaration(const Json&);  // includes frozen resources, never reads a user store
Files capture(const std::filesystem::path&, uint64_t ceiling, const std::atomic<bool>& cancel,
              bool allowEmptyDirectories = false);
// Cleanup-only capsule inventory; never use its larger bounds to admit a store.
Files captureOperationScratch(const std::filesystem::path&, uint64_t ceiling,
                              const std::atomic<bool>& cancel);
void verifyEvidence(const Json& result, const Json& declaration, const std::string& snapshot, const Files&);

struct Operation {
  std::filesystem::path packageRoot;
  Json declaration;
  Json packageInventory;  // [{file,sha256}]; exact closure from verified mesh manifest
  Files store;
  Bytes input;
  std::filesystem::path scratch;  // unique host-owned, never the live store
  bool install = false;
};
struct Result {
  Json terminal;
  Files candidate;
};
// Blocking only on a host worker; all I/O/deadlines/cancellation are bounded.
Result run(const Operation&, const std::atomic<bool>& cancel,
           const std::function<void(const Json&)>& progress = {});

class Store {
 public:
  // Where the runtime files the operation reads live. Unset: packageRoot. An archived mesh runtime supplies the verified
  // private copy's hand-mesh folder instead; the function may wait for it and throws Error on failure or cancellation.
  using RuntimeRoot = std::function<std::filesystem::path(const std::atomic<bool>& cancel)>;
  Store(std::filesystem::path packageRoot, Json manifest, RuntimeRoot runtimeRoot = {});
  Json check(const std::atomic<bool>& cancel);
  Json install(const Bytes& input, const std::atomic<bool>& cancel,
               const std::function<void(const Json&)>& progress = {});
#ifdef PREREQUISITE_TESTING
  // Compiled out of the real host, not a package/config/environment setting.
  std::filesystem::path testParent;
  std::function<void(const char*)> killPoint;
#endif
 private:
  std::filesystem::path root_;
  RuntimeRoot runtimeRoot_;
  Json manifest_, declaration_;
  Json transact(const Bytes* input, const std::atomic<bool>&, const std::function<void(const Json&)>&);
};
}  // namespace prerequisite
