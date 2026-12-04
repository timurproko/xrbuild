#pragma once
#include "prerequisite_runtime.h"
#include "include/cef_browser.h"
#include "include/cef_render_process_handler.h"
#include "include/cef_values.h"
namespace prerequisite {
// Renderer helpers only recognize browsers explicitly enrolled by browser-process
// extra_info. They never add installer authority to an application's host info.
bool dialogBrowserCreated(CefRefPtr<CefBrowser>, CefRefPtr<CefDictionaryValue>);
bool dialogContextCreated(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, CefRefPtr<CefV8Context>);
void dialogBrowserDestroyed(CefRefPtr<CefBrowser>);
class Dialog {
 public:
  using Install = std::function<void(Bytes, std::function<void(Json)>, std::function<void(Json)>)>;
  Dialog();
  ~Dialog();
  // Called on the CEF UI thread. Resources are verified and pinned before creation.
  bool open(HWND owner, const std::filesystem::path& runtimeRoot, const Json& declaration,
            const std::string& theme, Install, std::function<void()> cancel, std::function<void()> hide);
  void pump();
  void resize();  // native owner WM_SIZE; no app/provider pause or renderer authority
  void close();
  bool closed() const;
#ifdef PREREQUISITE_TESTING
  void testExecute(const std::string&);
  void testNavigate();
  void testCloseWindow();
  Json testResult() const;
  HWND testPicker() const;
  void testPickerFolders(std::filesystem::path downloads, std::filesystem::path documents);
  int testBlockedPopups() const;
  void testHelpOpener(std::function<bool(const std::wstring&)>);
  void testSendHelp(const Json& value, const std::string& context = "current", const Dialog* foreign = nullptr);
#endif
 private:
  struct State;
  std::shared_ptr<State> state_;
};
}  // namespace prerequisite
