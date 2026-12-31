## ADDED Requirements

### Requirement: The desktop page follows its window

On a display that leaves the page size to the window, the desktop host SHALL resize the page to the window's client area whenever the window is resized, so the page is never stretched. A display that sizes the page itself, an `--eye-res` override, a side by side 3D view, an icon render and a minimized window SHALL keep the page they have.

#### Scenario: A resized window
- **WHEN** a desktop window that opened at 1520 by 856 is resized to 2364 by 1720
- **THEN** the page becomes 2364 by 1720 and circles stay round

### Requirement: Apps read the part of the panel the window shows

`Runtime.visibleDisplay()` SHALL return the part of the panel the window shows, in metres: the whole display in 3D and in a headset, and the uncropped middle of a mono view that covers a window of another shape.

#### Scenario: A narrow window
- **WHEN** a mono view covers a window narrower than the display
- **THEN** `visibleDisplay()` reports the full panel height and only the width the window shows
