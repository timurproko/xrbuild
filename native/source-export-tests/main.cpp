#include "plugins.h"
#include "log.h"
#include <cstdio>

// Discovery does not need the host logger, application data or CEF.
namespace logx { void line(const char*, ...) {} }
std::string narrow(const std::wstring& value) {
  std::string result;
  for (wchar_t c : value) result += c < 128 ? static_cast<char>(c) : '?';
  return result;
}

int wmain(int argc, wchar_t** argv) {
  if (argc != 2) return 1;
  plugins::Catalog catalog;
  catalog.scan({argv[1]});
  const auto* plugin = catalog.find(XRB_ROLE_INPUT, "neutral");
  if (!plugin) {
    std::puts("FAIL discover neutral");
    for (const auto& r : catalog.rejected()) std::printf("  rejected %s: %s\n", narrow(r.path).c_str(), r.reason.c_str());
    return 2;
  }
  std::string error;
  HMODULE module = catalog.load(*plugin, &error);
  if (!module || !plugins::providerCreateExport(module, XRB_ROLE_INPUT)) return 3;
  if (plugins::providerCreateExport(module, XRB_ROLE_DISPLAY)) return 4;
  if (plugins::providerCreateExport(module, 0)) return 5;
  // No fallback: an xrb_ file is never scanned, and former export names under app_ are rejected.
  if (catalog.find(XRB_ROLE_INPUT, "former") || catalog.find(XRB_ROLE_INPUT, "renamed")) { std::puts("FAIL former names loaded"); return 6; }
  if (catalog.all().size() != 1 || catalog.rejected().size() != 1 || catalog.rejected()[0].path.find(L"app_renamed.dll") == std::wstring::npos) return 7;
  std::puts("PASS neutral names load; former file prefix and export names do not");
  return 0;
}
