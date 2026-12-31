#pragma once
// The microphone in this windowless browser. Chromium shows no permission prompt here, so every getUserMedia request
// reaches OnRequestMediaAccessPermission, and CEF refuses a request nobody answers. The host grants one kind only: the
// microphone alone, asked by the page of the app the host was launched with (its frame and the top frame both on the
// launch page's origin), when that app declares Voice Assistant (the launch config's "microphone": true). Camera,
// screen and window capture, a request that mixes them with the microphone, other origins and the app's origin framed
// by another page are refused.
#include <cstdint>
#include <string>

#include "include/cef_parser.h"
#include "include/cef_permission_handler.h"
#include "log.h"

namespace microphone {

// The origin of an http or https URL as Chromium writes it ("https://app.local/"); empty for any other URL, so a
// file: or about: page never matches.
inline std::string originOf(const std::string& url) {
  CefURLParts parts;
  if (url.empty() || !CefParseURL(url, parts)) return "";
  const std::string scheme = CefString(&parts.scheme).ToString();
  if (scheme != "http" && scheme != "https") return "";
  return CefString(&parts.origin).ToString();
}

class Permission : public CefPermissionHandler {
 public:
  Permission(bool declared, const std::string& launchUrl) : declared_(declared), appOrigin_(originOf(launchUrl)) {}

  // Why the request is refused; empty when it is granted.
  std::string refusal(const std::string& requestingOrigin, const std::string& topUrl, uint32_t requested) const {
    if (!declared_) return "the app does not declare Voice Assistant";
    if (requested != CEF_MEDIA_PERMISSION_DEVICE_AUDIO_CAPTURE) return "it is not for the microphone alone";
    if (appOrigin_.empty() || originOf(requestingOrigin) != appOrigin_ || originOf(topUrl) != appOrigin_)
      return "it does not come from the app's own page";
    return "";
  }

  void answer(const std::string& requestingOrigin, const std::string& topUrl, uint32_t requested,
              CefRefPtr<CefMediaAccessCallback> callback) const {
    const std::string why = refusal(requestingOrigin, topUrl, requested);
    if (why.empty()) {
      LOGI("[host] microphone granted for %s", appOrigin_.c_str());
      callback->Continue(CEF_MEDIA_PERMISSION_DEVICE_AUDIO_CAPTURE);
    } else {
      LOGI("[host] microphone refused for %s: %s", requestingOrigin.c_str(), why.c_str());
      callback->Cancel();
    }
  }

  bool OnRequestMediaAccessPermission(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame>, const CefString& requestingOrigin,
                                      uint32_t requested, CefRefPtr<CefMediaAccessCallback> callback) override {
    const CefRefPtr<CefFrame> top = browser ? browser->GetMainFrame() : nullptr;
    answer(requestingOrigin.ToString(), top ? top->GetURL().ToString() : "", requested, callback);
    return true;
  }
  IMPLEMENT_REFCOUNTING(Permission);

 private:
  const bool declared_;
  const std::string appOrigin_;
};

}  // namespace microphone
