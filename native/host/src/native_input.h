#pragma once
// Pure Win32 mouse-message translation for the app window. No hooks, no injection: only messages
// the host window itself receives. Kept free of windowsx.h so it can sit next to the CEF headers.
#include <windows.h>
#include <optional>

namespace nativeinput {
enum class MouseAction { Move, Down, Up, Wheel };
enum MouseButton { kLeft = 0, kMiddle = 1, kRight = 2 };
// Mirrors CEF's EVENTFLAG_* bits, so translation needs no CEF header.
inline constexpr unsigned kShift = 1u << 1, kControl = 1u << 2, kAlt = 1u << 3, kLeftButton = 1u << 4, kMiddleButton = 1u << 5, kRightButton = 1u << 6;
struct MouseInput {
  MouseAction action = MouseAction::Move;
  int x = 0, y = 0;            // window client pixels
  int button = kLeft;          // Down/Up only
  int wheelX = 0, wheelY = 0;  // CEF wheel deltas (WHEEL_DELTA units, Chromium sign convention)
  unsigned flags = 0;          // CEF event flags: held buttons and modifiers
};
inline unsigned flagsFrom(WPARAM keys, bool alt) {
  const auto k = GET_KEYSTATE_WPARAM(keys);
  return ((k & MK_SHIFT) ? kShift : 0) | ((k & MK_CONTROL) ? kControl : 0) | (alt ? kAlt : 0) |
         ((k & MK_LBUTTON) ? kLeftButton : 0) | ((k & MK_MBUTTON) ? kMiddleButton : 0) | ((k & MK_RBUTTON) ? kRightButton : 0);
}
// Wheel messages carry screen coordinates; `window` maps them to the client area when given.
inline std::optional<MouseInput> translate(UINT m, WPARAM w, LPARAM l, bool alt, HWND window = nullptr) {
  MouseInput in;
  in.x = static_cast<int>(static_cast<short>(LOWORD(l)));
  in.y = static_cast<int>(static_cast<short>(HIWORD(l)));
  in.flags = flagsFrom(w, alt);
  switch (m) {
    case WM_MOUSEMOVE: return in;
    case WM_LBUTTONDOWN: case WM_LBUTTONDBLCLK: in.action = MouseAction::Down; in.button = kLeft; return in;
    case WM_MBUTTONDOWN: case WM_MBUTTONDBLCLK: in.action = MouseAction::Down; in.button = kMiddle; return in;
    case WM_RBUTTONDOWN: case WM_RBUTTONDBLCLK: in.action = MouseAction::Down; in.button = kRight; return in;
    case WM_LBUTTONUP: in.action = MouseAction::Up; in.button = kLeft; return in;
    case WM_MBUTTONUP: in.action = MouseAction::Up; in.button = kMiddle; return in;
    case WM_RBUTTONUP: in.action = MouseAction::Up; in.button = kRight; return in;
    case WM_MOUSEWHEEL: case WM_MOUSEHWHEEL: {
      if (window) { POINT p{in.x, in.y}; if (!ScreenToClient(window, &p)) return std::nullopt; in.x = p.x; in.y = p.y; }
      const int delta = GET_WHEEL_DELTA_WPARAM(w);
      in.action = MouseAction::Wheel;
      // Positive vertical wheel scrolls up (Chromium passes it through); a right tilt scrolls right.
      if (m == WM_MOUSEWHEEL) in.wheelY = delta; else in.wheelX = -delta;
      return in;
    }
  }
  return std::nullopt;
}
}  // namespace nativeinput
