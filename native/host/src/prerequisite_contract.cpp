#include "prerequisite_runtime.h"
#include <bcrypt.h>
#include <sddl.h>
#include <algorithm>
#include <set>
#include <cwctype>
#include <regex>
#include <urlmon.h>
#include <ws2tcpip.h>
#include <optional>
// The application requires Windows 11. Expose the SDK types while loading the
// system IDNA entry points lazily, only for declarations which contain help.
#pragma push_macro("NTDDI_VERSION")
#undef NTDDI_VERSION
#define NTDDI_VERSION NTDDI_WIN10_RS3
#include <icu.h>
#pragma pop_macro("NTDDI_VERSION")
#pragma comment(lib, "urlmon.lib")
#pragma comment(lib, "oleaut32.lib")
namespace prerequisite {
namespace fs = std::filesystem;
std::wstring wide(const std::string& s) {
  int n = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, s.data(), int(s.size()), nullptr, 0);
  if (!n && !s.empty()) throw Error("format");
  std::wstring out(n, 0);
  if (n) MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, s.data(), int(s.size()), out.data(), n);
  return out;
}
std::string utf8(const std::wstring& s) {
  int n = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, s.data(), int(s.size()), nullptr, 0, nullptr,
                              nullptr);
  if (!n && !s.empty()) throw Error("format");
  std::string out(n, 0);
  if (n)
    WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, s.data(), int(s.size()), out.data(), n, nullptr,
                        nullptr);
  return out;
}
static std::string hex(const unsigned char* p, size_t n) {
  std::string s;
  s.reserve(n * 2);
  for (size_t i = 0; i < n; ++i) {
    s += "0123456789abcdef"[p[i] >> 4];
    s += "0123456789abcdef"[p[i] & 15];
  }
  return s;
}
std::string randomId() {
  unsigned char p[32];
  if (BCryptGenRandom(nullptr, p, sizeof(p), BCRYPT_USE_SYSTEM_PREFERRED_RNG)) throw Error("internal");
  return hex(p, sizeof(p));
}
std::string userSid() {
  HANDLE raw = nullptr;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &raw)) throw Error("permission");
  Handle token(raw);
  DWORD size = 0;
  GetTokenInformation(raw, TokenUser, nullptr, 0, &size);
  if (!size || size > 65536) throw Error("permission");
  Bytes bytes(size);
  if (!GetTokenInformation(raw, TokenUser, bytes.data(), size, &size)) throw Error("permission");
  LPWSTR text = nullptr;
  if (!ConvertSidToStringSidW(reinterpret_cast<TOKEN_USER*>(bytes.data())->User.Sid, &text))
    throw Error("permission");
  std::string result = utf8(text);
  LocalFree(text);
  return result;
}
std::string hash(const Bytes& data) {
  BCRYPT_ALG_HANDLE alg = nullptr;
  BCRYPT_HASH_HANDLE h = nullptr;
  unsigned char digest[32];
  bool ok = !BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0) &&
            !BCryptCreateHash(alg, &h, nullptr, 0, nullptr, 0, 0);
  for (size_t at = 0; ok && at < data.size();) {
    ULONG n = ULONG(std::min<size_t>(65536, data.size() - at));
    ok = !BCryptHashData(h, const_cast<PUCHAR>(data.data() + at), n, 0);
    at += n;
  }
  if (ok) ok = !BCryptFinishHash(h, digest, sizeof(digest), 0);
  if (h) BCryptDestroyHash(h);
  if (alg) BCryptCloseAlgorithmProvider(alg, 0);
  if (!ok) throw Error("internal");
  return hex(digest, 32);
}
void keys(const Json& j, std::initializer_list<const char*> allowed,
          std::initializer_list<const char*> required) {
  if (!j.is_object()) throw Error("format");
  for (const auto& [key, val] : j.items()) {
    bool found = false;
    for (auto a : allowed)
      if (key == a) found = true;
    if (!found) throw Error("format");
  }
  for (auto r : required)
    if (!j.contains(r)) throw Error("format");
}
static bool id(const Json& j) {
  if (!j.is_string()) return false;
  auto s = j.get<std::string>();
  return !s.empty() && s.size() <= 128 && std::isalnum((unsigned char)s.front()) &&
         s.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-") ==
             std::string::npos;
}
static bool text(const Json& j, size_t max) {
  if (!j.is_string()) return false;
  auto s = j.get<std::string>();
  const auto decoded = wide(s);
  const bool nonBlank = std::any_of(decoded.begin(), decoded.end(), [](wchar_t c) {
    return !iswspace(c) && c != 0x00a0 && c != 0xfeff && c != 0x1680 && !(c >= 0x2000 && c <= 0x200a) &&
           c != 0x2028 && c != 0x2029 && c != 0x202f && c != 0x205f && c != 0x3000;
  });
  static const std::regex drivePath(R"([a-zA-Z]:/)");
  return nonBlank && decoded.size() <= max && s.find_first_of("<>\\") == std::string::npos &&
         !std::regex_search(s, drivePath) && s.find("://") == std::string::npos &&
         s.find("${") == std::string::npos &&
         std::none_of(s.begin(), s.end(), [](unsigned char c) { return c < 32 || c == 127; });
}
// ECMAScript whitespace, shared with the data-only help validator. Do not use
// locale-dependent iswspace: URL rejection and caption trim must agree in both hosts.
static bool helpSpace(wchar_t c) {
  return c == 0x20 || (c >= 0x09 && c <= 0x0d) || c == 0x00a0 || c == 0x1680 ||
         (c >= 0x2000 && c <= 0x200a) || c == 0x2028 || c == 0x2029 || c == 0x202f ||
         c == 0x205f || c == 0x3000 || c == 0xfeff;
}
static void helpIPv4(std::string host) {
  // WHATWG's special-host rule: a host ending in a number is an IPv4
  // address (including its legacy hex/octal forms), never a DNS fallback.
  if (!host.empty() && host.back() == '.') host.pop_back();
  std::vector<std::string> parts;
  for (size_t at = 0;;) {
    auto end = host.find('.', at);
    parts.push_back(host.substr(at, end == std::string::npos ? end : end - at));
    if (end == std::string::npos) break;
    at = end + 1;
  }
  auto number = [](std::string value) -> std::optional<uint64_t> {
    if (value.empty()) return std::nullopt;
    unsigned base = 10;
    if (value.size() >= 2 && value[0] == '0') {
      if (value[1] == 'x' || value[1] == 'X') { base = 16; value.erase(0, 2); }
      else { base = 8; value.erase(0, 1); }
    }
    uint64_t n = 0;
    for (auto c : value) {
      unsigned digit = c >= '0' && c <= '9' ? unsigned(c - '0') :
                       c >= 'a' && c <= 'f' ? unsigned(c - 'a' + 10) :
                       c >= 'A' && c <= 'F' ? unsigned(c - 'A' + 10) : 255;
      if (digit >= base) return std::nullopt;
      n = std::min<uint64_t>(0x100000000ULL, n * base + digit);
    }
    return n;
  };
  const auto& last = parts.back();
  const bool decimal = !last.empty() && last.find_first_not_of("0123456789") == std::string::npos;
  if (!decimal && !number(last)) return;
  if (parts.size() > 4) throw Error("format");
  for (size_t i = 0; i < parts.size(); ++i) {
    auto n = number(parts[i]);
    const uint64_t ceiling = i + 1 == parts.size() ? 1ULL << (8 * (5 - parts.size())) : 256;
    if (!n || *n >= ceiling) throw Error("format");
  }
}
static std::string helpDomain(const std::string& host) {
  // UTS #46 with the shared URL parser's bidi/context-J and nontransitional
  // checks. Windows URI parsing alone accepts invalid embedded joiners.
  struct SystemIcu {
    HMODULE module = LoadLibraryExW(L"icu.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    ~SystemIcu() { if (module) FreeLibrary(module); }
  } library;
  if (!library.module) throw Error("format");
  auto open = reinterpret_cast<decltype(&uidna_openUTS46)>(GetProcAddress(library.module, "uidna_openUTS46"));
  auto convert = reinterpret_cast<decltype(&uidna_nameToASCII_UTF8)>(GetProcAddress(library.module, "uidna_nameToASCII_UTF8"));
  auto close = reinterpret_cast<decltype(&uidna_close)>(GetProcAddress(library.module, "uidna_close"));
  if (!open || !convert || !close) throw Error("format");
  UErrorCode status = U_ZERO_ERROR;
  auto idna = open(UIDNA_CHECK_BIDI | UIDNA_CHECK_CONTEXTJ | UIDNA_NONTRANSITIONAL_TO_ASCII, &status);
  if (U_FAILURE(status) || !idna) throw Error("format");
  UIDNAInfo info = UIDNA_INFO_INITIALIZER;
  char ascii[8192]{};
  const auto size = convert(idna, host.data(), int32_t(host.size()), ascii, sizeof(ascii), &info, &status);
  close(idna);
  // WHATWG does not require STD3, DNS length or hyphen-position checks. All
  // other errors (especially contextual joiners/bidi and invalid ACE) refuse.
  constexpr uint32_t tolerated = UIDNA_ERROR_EMPTY_LABEL | UIDNA_ERROR_LABEL_TOO_LONG |
      UIDNA_ERROR_DOMAIN_NAME_TOO_LONG | UIDNA_ERROR_LEADING_HYPHEN |
      UIDNA_ERROR_TRAILING_HYPHEN | UIDNA_ERROR_HYPHEN_3_4;
  if (U_FAILURE(status) || size <= 0 || size >= sizeof(ascii) || (info.errors & ~tolerated))
    throw Error("format");
  std::string result(ascii, size);
  if (result.find_first_of(" #%/:<>?@[\\]^|") != std::string::npos ||
      std::any_of(result.begin(), result.end(), [](unsigned char c) { return c <= 32 || c == 127; }))
    throw Error("format");
  return result;
}
static Json helpLink(const Json& j) {
  keys(j, {"text", "url"}, {"text", "url"});
  if (!j.at("text").is_string() || !j.at("url").is_string()) throw Error("format");
  auto caption = wide(j.at("text").get<std::string>());
  auto url = j.at("url").get<std::string>();
  auto decoded = wide(url);
  if (caption.size() > 40 || decoded.size() > 2048 ||
      std::any_of(caption.begin(), caption.end(), [](wchar_t c) {
        return c < 32 || c == 127 || c == '<' || c == '>';
      }) || std::any_of(decoded.begin(), decoded.end(), [](wchar_t c) {
        return helpSpace(c) || c < 32 || c == 127 || c == '\\' || c == '<' || c == '>' ||
               c == '"' || c == '\'';
      }))
    throw Error("format");
  auto first = std::find_if_not(caption.begin(), caption.end(), helpSpace);
  auto last = std::find_if_not(caption.rbegin(), caption.rend(), helpSpace).base();
  if (first >= last) throw Error("format");
  caption = std::wstring(first, last);
  auto scheme = url.substr(0, 8);
  std::transform(scheme.begin(), scheme.end(), scheme.begin(), [](unsigned char c) { return char(std::tolower(c)); });
  if (scheme != "https://" || url.size() == 8 || url[8] == '/' || url[8] == '?' || url[8] == '#')
    throw Error("format");
  auto authority = url.substr(8, url.find_first_of("/?#", 8) - 8);
  if (authority.find('@') != std::string::npos) throw Error("format");
  auto digit = [](char c) -> int {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    return -1;
  };
  for (size_t i = 0; i < url.size(); ++i) if (url[i] == '%') {
    if (i + 2 >= url.size() || digit(url[i + 1]) < 0 || digit(url[i + 2]) < 0) throw Error("format");
    auto byte = digit(url[i + 1]) * 16 + digit(url[i + 2]);
    if (byte < 32 || byte == 127) throw Error("format");
    i += 2;
  }
  // URI parsers on Windows accept malformed bracket hosts and service-name ports;
  // the shared WHATWG validator does not. Validate the authority explicitly too.
  std::string host = authority, port;
  if (authority.front() == '[') {
    auto end = authority.find(']');
    if (end == std::string::npos) throw Error("format");
    auto addressText = authority.substr(1, end - 1);
    // InetPton accepts leading zeros in dotted IPv4 tails; WHATWG forbids them.
    if (addressText.find('.') != std::string::npos) {
      auto tail = addressText.substr(addressText.rfind(':') + 1);
      unsigned parts = 0;
      for (size_t at = 0;;) {
        auto dot = tail.find('.', at);
        auto part = tail.substr(at, dot == std::string::npos ? dot : dot - at);
        if (++parts > 4 || part.empty() || part.size() > 3 ||
            (part.size() > 1 && part.front() == '0') ||
            part.find_first_not_of("0123456789") != std::string::npos || std::stoul(part) > 255)
          throw Error("format");
        if (dot == std::string::npos) break;
        at = dot + 1;
      }
      if (parts != 4) throw Error("format");
    }
    IN6_ADDR address{};
    if (InetPtonW(AF_INET6, wide(addressText).c_str(), &address) != 1)
      throw Error("format");
    if (end + 1 < authority.size()) {
      if (authority[end + 1] != ':') throw Error("format");
      port = authority.substr(end + 2);
    }
  } else {
    auto colon = host.find(':');
    if (colon != std::string::npos) {
      port = host.substr(colon + 1);
      host.resize(colon);
    }
    std::string unescaped;
    for (size_t i = 0; i < host.size(); ++i) {
      if (host[i] == '%') {
        unescaped += char(digit(host[i + 1]) * 16 + digit(host[i + 2]));
        i += 2;
      } else unescaped += host[i];
    }
    if (unescaped.empty() || unescaped.find_first_of(" #%/:<>?@[\\]^|") != std::string::npos)
      throw Error("format");
    wide(unescaped);  // Reject invalid percent-encoded UTF-8 in the hostname.
    helpIPv4(helpDomain(unescaped));
  }
  unsigned portNumber = 0;
  for (auto c : port) {
    if (c < '0' || c > '9') throw Error("format");
    portNumber = portNumber * 10 + unsigned(c - '0');
    if (portNumber > 65535) throw Error("format");
  }
  // Parsing only: no URL is fetched or opened while reading a declaration.
  IUri* uri = nullptr;
  if (FAILED(CreateUri(decoded.c_str(), Uri_CREATE_NO_DECODE_EXTRA_INFO, 0, &uri)) || !uri)
    throw Error("format");
  BOOL hasHost = FALSE;
  const auto status = uri->HasProperty(Uri_PROPERTY_HOST, &hasHost);
  BSTR hostname = nullptr;
  const auto hostStatus = uri->GetHost(&hostname);
  const bool valid = SUCCEEDED(status) && hasHost && SUCCEEDED(hostStatus) && hostname && *hostname;
  SysFreeString(hostname);
  uri->Release();
  if (!valid) throw Error("format");
  return {{"text", utf8(caption)}, {"url", url}};
}
static uint64_t number(const Json& j, uint64_t max, bool zero = false) {
  if (!j.is_number_unsigned() && !j.is_number_integer()) throw Error("format");
  if (j.get<double>() < (zero ? 0 : 1) || j.get<double>() > double(max)) throw Error("limit");
  return j.get<uint64_t>();
}
bool safePath(const std::string& s, bool dot) {
  if (dot && s == ".") return true;
  if (s.empty() || s.size() > relativePathLimit || s.front() == '/' || s.find_first_of("\\:<>\"|?*") != std::string::npos)
    return false;
  size_t at = 0;
  while (at <= s.size()) {
    auto end = s.find('/', at);
    auto part = s.substr(at, end == std::string::npos ? end : end - at);
    if (part.empty() ||
        !std::isalnum(static_cast<unsigned char>(part.front())) && part.front() != '_' &&
            part.front() != '-' ||
        part.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-") !=
            std::string::npos ||
        part == "." || part == ".." || part.back() == '.' || part.back() == ' ' ||
        std::any_of(part.begin(), part.end(), [](unsigned char c) { return c < 32 || c == 127; }))
      return false;
    auto base = part.substr(0, part.find('.'));
    std::transform(base.begin(), base.end(), base.begin(),
                   [](unsigned char c) { return char(std::toupper(c)); });
    if (base == "CON" || base == "PRN" || base == "AUX" || base == "NUL" ||
        base.size() == 4 && (base.substr(0, 3) == "COM" || base.substr(0, 3) == "LPT") && base[3] >= '0' &&
            base[3] <= '9')
      return false;
    if (end == std::string::npos) return true;
    at = end + 1;
  }
  return false;
}
Json declaration(const Json& j) {
  keys(j, {"version", "id", "store", "texts", "accept", "check", "install", "limits", "resources", "helpLink"},
       {"version", "id", "store", "texts", "accept", "check", "install", "limits"});
  if (j.dump().size() > 65536 || j.at("version") != 1 || !id(j.at("id"))) throw Error("format");
  auto& s = j.at("store");
  keys(s, {"knownFolder", "child", "schema", "version", "compatibility"},
       {"knownFolder", "child", "schema", "version", "compatibility"});
  if (s.at("knownFolder") != "localAppData" || !id(s.at("child")) || !id(s.at("schema")) ||
      !id(s.at("compatibility")) || !safePath(s.at("child")))
    throw Error("format");
  number(s.at("version"), 65535);
  auto& t = j.at("texts");
  keys(t, {"title", "status", "fileLabel", "chooseLabel"}, {"title", "status", "fileLabel", "chooseLabel"});
  for (auto [k, n] : std::initializer_list<std::pair<const char*, int>>{
           {"title", 80}, {"status", 240}, {"fileLabel", 160}, {"chooseLabel", 80}})
    if (!text(t.at(k), n)) throw Error("format");
  const auto& a = j.at("accept");
  if (!a.is_array() || a.empty() || a.size() > 8) throw Error("format");
  std::set<std::string> seen;
  for (auto& v : a) {
    if (!v.is_string()) throw Error("format");
    auto e = v.get<std::string>();
    if (e.size() < 2 || e.size() > 17 || e[0] != '.' ||
        e.substr(1).find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789") != std::string::npos ||
        !seen.insert(e).second)
      throw Error("format");
  }
  const auto& l = j.at("limits");
  keys(l, {"archiveBytes", "memoryBytes", "scratchBytes", "storeBytes", "checkMs", "installMs"},
       {"archiveBytes", "memoryBytes", "scratchBytes", "storeBytes", "checkMs", "installMs"});
  for (auto [k, n] : std::initializer_list<std::pair<const char*, uint64_t>>{{"archiveBytes", 268435456},
                                                                             {"memoryBytes", 536870912},
                                                                             {"scratchBytes", 805306368},
                                                                             {"storeBytes", 134217728},
                                                                             {"checkMs", 30000},
                                                                             {"installMs", 120000}})
    number(l.at(k), n);
  for (auto op : {"check", "install"}) {
    const auto& p = j.at(op);
    keys(p, {"version", "program", "cwd", "args"}, {"version", "program", "cwd", "args"});
    if (p.at("version") != 1 || !p.at("program").is_string() || !safePath(p.at("program")) ||
        !p.at("cwd").is_string() || !safePath(p.at("cwd"), true) || !p.at("args").is_array() ||
        p.at("args").size() > 16)
      throw Error("format");
    seen.clear();
    for (const auto& arg : p.at("args")) {
      if (arg.is_string()) {
        const auto literal = arg.get<std::string>();
        static const std::regex atom(R"((?:[a-zA-Z0-9_][a-zA-Z0-9_-]*|-?\d+(?:\.\d+)?))");
        static const std::regex flag(R"(--?[a-zA-Z][a-zA-Z0-9-]*)");
        const auto eq = literal.find('=');
        if (literal.empty() || literal.size() > 256 ||
            !(literal == "--" || std::regex_match(literal, atom) || std::regex_match(literal, flag) ||
              eq != std::string::npos && std::regex_match(literal.substr(0, eq), flag) &&
                  std::regex_match(literal.substr(eq + 1), atom)))
          throw Error("format");
        continue;
      }
      keys(arg, {"capability", "file", "directory", "flag"});
      int count =
          int(arg.contains("capability")) + int(arg.contains("file")) + int(arg.contains("directory"));
      if (count != 1) throw Error("format");
      if (arg.contains("flag")) {
        auto f = arg.at("flag").get<std::string>();
        if (f.size() < 2 ||
            !std::regex_match(f, std::regex(arg.contains("capability") ? R"(--?[a-zA-Z][a-zA-Z0-9-]{0,63})"
                                                                       : R"(--?[a-zA-Z][a-zA-Z0-9-]*)")))
          throw Error("format");
      }
      if (arg.contains("capability")) {
        auto c = arg.at("capability").get<std::string>();
        if (c != "user-store" && (std::string(op) == "check" || c != "input-file" && c != "scratch") ||
            !seen.insert(c).second)
          throw Error("format");
      } else {
        auto k = arg.contains("file") ? "file" : "directory";
        if (!arg.at(k).is_string() || !safePath(arg.at(k), k == std::string("directory")) ||
            arg.at(k).get<std::string>().size() +
                    (arg.contains("flag") ? arg.at("flag").get<std::string>().size() : 0) + 1 >
                256)
          throw Error("format");
      }
    }
    if (!seen.count("user-store") || std::string(op) == "install" && seen.size() != 3) throw Error("format");
  }
  if (j.contains("resources")) {
    auto& r = j.at("resources");
    keys(r, {"view", "module", "files"}, {"view", "module", "files"});
    if (r.at("view") != "prerequisites/index.html" || r.at("module") != "prerequisites/setup.mjs" ||
        !r.at("files").is_object() || r.at("files").size() > 32)
      throw Error("format");
    for (auto& [name, digest] : r.at("files").items())
      if (!safePath(name) || !digest.is_string() || digest.get<std::string>().size() != 64 ||
          digest.get<std::string>().find_first_not_of("0123456789abcdef") != std::string::npos)
        throw Error("format");
  }
  auto result = j;
  if (j.contains("helpLink")) result["helpLink"] = helpLink(j.at("helpLink"));
  return result;
}
// Directory handles deny deletion/replacement while descendant paths are opened. All
// ancestors are held, including the volume-root chain; never follow a checked-then-swapped path.
std::vector<Handle> pinDirectories(const fs::path& p) {
  auto absolute = fs::absolute(p).lexically_normal();
  std::vector<Handle> out;
  fs::path at = absolute.root_path();
  for (const auto& part : absolute.relative_path()) {
    at /= part;
    Handle h(CreateFileW(at.c_str(), FILE_READ_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                         OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
    BY_HANDLE_FILE_INFORMATION info{};
    if (!h || !GetFileInformationByHandle(h.value, &info) ||
        !(info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) ||
        info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT)
      throw Error("integrity");
    out.push_back(std::move(h));
  }
  return out;
}
Bytes readFile(const fs::path& p, uint64_t ceiling) {
  auto dirs = pinDirectories(p.parent_path());
  Handle h(CreateFileW(p.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING,
                       FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_SEQUENTIAL_SCAN, nullptr));
  BY_HANDLE_FILE_INFORMATION info{};
  if (!h || !GetFileInformationByHandle(h.value, &info)) throw Error("permission");
  if (info.nNumberOfLinks != 1 ||
      info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT))
    throw Error("integrity");
  uint64_t n = (uint64_t(info.nFileSizeHigh) << 32) | info.nFileSizeLow;
  if (n > ceiling) throw Error("limit");
  Bytes b(size_t(n), 0);
  size_t at = 0;
  while (at < b.size()) {
    DWORD got = 0, amount = DWORD(std::min<size_t>(65536, b.size() - at));
    if (!ReadFile(h.value, b.data() + at, amount, &got, nullptr) || !got) throw Error("integrity");
    at += got;
  }
  return b;
}
void writeFile(const fs::path& p, const Bytes& b) {
  auto dirs = pinDirectories(p.parent_path());
  Handle h(CreateFileW(p.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW,
                       FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
  if (!h) throw Error("permission");
  size_t at = 0;
  while (at < b.size()) {
    DWORD n = 0;
    if (!WriteFile(h.value, b.data() + at, DWORD(std::min<size_t>(65536, b.size() - at)), &n, nullptr) || !n)
      throw Error("permission");
    at += n;
  }
  if (!FlushFileBuffers(h.value)) throw Error("permission");
}
Json inventory(const Files& files) {
  Json out = Json::array();
  for (const auto& [name, b] : files)
    out.push_back({{"file", name}, {"bytes", b.size()}, {"sha256", hash(b)}});
  return out;
}
static Files captureTree(const fs::path& root, uint64_t ceiling, const std::atomic<bool>& cancel,
                         bool allowEmptyDirectories, bool operationScratch) {
  auto dirs = pinDirectories(root);
  Files out;
  uint64_t size = 0;
  size_t payloadFiles = 0;
  // A 240-byte runtime path has at most 120 one-character components. Include
  // every possible parent, the tools directory and the separate profile marker.
  const size_t entryLimit = operationScratch ? runtimeFileLimit * ((relativePathLimit + 1) / 2) + 2 : 32768;
  std::set<std::wstring> seen;
  for (const auto& entry : fs::recursive_directory_iterator(root)) {
    if (cancel) throw Error("interrupted");
    auto relative = utf8(entry.path().lexically_relative(root).generic_wstring());
    const bool marker = operationScratch && relative == "sandbox-profile";
    const bool tools = operationScratch && relative == "tools";
    const bool safe = operationScratch
                          ? marker || tools || relative.rfind("tools/", 0) == 0 && safePath(relative.substr(6))
                          : safePath(relative);
    if (seen.size() >= entryLimit || !safe) throw Error("integrity");
    auto lower = wide(relative);
    std::transform(lower.begin(), lower.end(), lower.begin(), towlower);
    if (!seen.insert(lower).second) throw Error("integrity");
    DWORD attr = GetFileAttributesW(entry.path().c_str());
    if (attr == INVALID_FILE_ATTRIBUTES || attr & FILE_ATTRIBUTE_REPARSE_POINT ||
        tools && !(attr & FILE_ATTRIBUTE_DIRECTORY) || marker && attr & FILE_ATTRIBUTE_DIRECTORY)
      throw Error("integrity");
    if (attr & FILE_ATTRIBUTE_DIRECTORY) {
      dirs.push_back(Handle(CreateFileW(entry.path().c_str(), FILE_READ_ATTRIBUTES,
                                        FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING,
                                        FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, nullptr)));
      BY_HANDLE_FILE_INFORMATION info{};
      if (!dirs.back() || !GetFileInformationByHandle(dirs.back().value, &info) ||
          info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT ||
          !(info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY))
        throw Error("integrity");
      continue;
    }
    if (!marker && ++payloadFiles > (operationScratch ? runtimeFileLimit : 4096)) throw Error("limit");
    auto b = readFile(entry.path(), ceiling - size);
    size += b.size();
    out.emplace(relative, std::move(b));
  }
  // Empty directories are not part of an exact file inventory.
  if (!allowEmptyDirectories)
    for (const auto& name : seen) {
      auto s = utf8(name);
      bool represented = false;
      for (auto& [file, b] : out) {
        auto f = wide(file);
        std::transform(f.begin(), f.end(), f.begin(), towlower);
        if (f == name || f.rfind(name + L"/", 0) == 0) represented = true;
      }
      if (!represented) throw Error("integrity");
    }
  return out;
}
Files capture(const fs::path& root, uint64_t ceiling, const std::atomic<bool>& cancel,
              bool allowEmptyDirectories) {
  return captureTree(root, ceiling, cancel, allowEmptyDirectories, false);
}
Files captureOperationScratch(const fs::path& root, uint64_t ceiling, const std::atomic<bool>& cancel) {
  return captureTree(root, ceiling, cancel, true, true);
}
void verifyEvidence(const Json& r, const Json& d, const std::string& snapshot, const Files& files) {
  keys(r, {"version", "id", "type", "state", "store", "snapshot", "files"},
       {"version", "id", "type", "state", "store", "snapshot", "files"});
  const auto& s = d.at("store");
  auto expected = Json{
      {"schema", s.at("schema")}, {"version", s.at("version")}, {"compatibility", s.at("compatibility")}};
  auto evidence = r.at("files");
  if (!evidence.is_array() || evidence.size() > 4096) throw Error("integrity");
  for (const auto& item : evidence) keys(item, {"file", "bytes", "sha256"}, {"file", "bytes", "sha256"});
  std::sort(evidence.begin(), evidence.end(), [](const Json& a, const Json& b) {
    return a.at("file").get<std::string>() < b.at("file").get<std::string>();
  });
  if (r.at("version") != 1 || r.at("type") != "result" || r.at("state") != "available" ||
      r.at("snapshot") != snapshot || r.at("store") != expected || files.empty() ||
      evidence != inventory(files))
    throw Error("integrity");
}
}  // namespace prerequisite
