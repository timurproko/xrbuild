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
  for (const char* name : {"legacy", "neutral"}) {
    const auto* plugin = catalog.find(XRB_ROLE_INPUT, name);
    if (!plugin) {
      std::printf("FAIL discover %s\n", name);
      for (const auto& r : catalog.rejected()) std::printf("  rejected %s: %s\n", narrow(r.path).c_str(), r.reason.c_str());
      return 2;
    }
    std::string error;
    HMODULE module = catalog.load(*plugin, &error);
    if (!module || !plugins::providerCreateExport(module, XRB_ROLE_INPUT)) return 3;
    if (plugins::providerCreateExport(module, XRB_ROLE_DISPLAY)) return 4;
    if (plugins::providerCreateExport(module, 0)) return 5;
    const bool neutral = std::string(name) == "neutral";
    if (!!GetProcAddress(module, "app_input_create") != neutral) return 6;
    if (!!GetProcAddress(module, "xrb_input_create") == neutral) return 7;
  }
  const auto* both = catalog.find(XRB_ROLE_INPUT, "both");
  if (!both || both->path.find(L"app_both.dll") == std::wstring::npos) { std::puts("FAIL app_ build does not win"); return 9; }
  if (catalog.all().size() != 3 || catalog.rejected().size() != 1 || catalog.rejected()[0].path.find(L"xrb_both.dll") == std::wstring::npos) return 8;
  std::puts("PASS legacy and neutral filenames, query exports, provider create exports, and app_ first");
  return 0;
}
