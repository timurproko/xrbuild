#pragma once
// The screen a managed desktop run was started for. The control panel names it by the identity of the one physical
// display it is (never by number or Windows name), and it is proven again here: when the display opens, right before
// the window is created, before it is shown and once it is shown. Anything else refuses; no other screen is used.
#include <windows.h>

#include <functional>
#include <string>
#include <vector>

namespace placement {

struct Screen {
  RECT rect{};
  std::wstring device;    // the GDI name, valid only for the moment it was read
  std::string targetKey;  // empty: cloned, or its display cannot be identified
};
/** What Windows says now; injected by the tests. */
struct Observations {
  std::function<std::vector<Screen>()> screens;
  std::function<std::wstring(HWND)> windowDevice;
};
enum class Outcome { ok, unavailable, ambiguous, mismatch };
struct Result {
  Outcome outcome = Outcome::unavailable;
  RECT rect{};
  std::wstring device;
  explicit operator bool() const { return outcome == Outcome::ok; }
};
/** The code the control panel accepts; never an identity, a name or a path. */
const char* code(Outcome outcome);
/** A safe sentence for the log and the display's error. */
const char* text(Outcome outcome);

/** The identity of an active monitor device path, as the control panel computes it (monitors.ts); empty when unusable. */
std::string targetKey(const std::wstring& devicePath);
bool validKey(const std::string& key);

Observations live();
/** The one screen that is this display now. */
Result resolve(const std::string& key, const std::vector<Screen>& screens);
/** Whether the window is on that display now. */
Result confirm(const std::string& key, const Observations& observe, HWND window);
/** Creates the window on the display and shows it, proving the screen before each step and at the end. */
Result place(const std::string& key, const Observations& observe, const std::function<HWND(const RECT&)>& create,
             const std::function<void()>& show);

/** The bounded line that answers the panel's start (--status=stdout style): `@monitor-placement {json}`. */
std::string record(const std::string& launch, Outcome outcome);
/** A launch token: 32 lower-case hexadecimal characters. */
bool validLaunch(const std::string& launch);

}  // namespace placement
