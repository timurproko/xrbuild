# scene-cursor Specification

## Purpose

Defines the mouse cursor an app shows: the cursor styles and how `auto` picks one for the display and view, the scene arrow drawn on 3D panels whose window spans the whole panel, the display capability that reports such a panel, and how the mouse maps onto the panel there.

## Requirements

### Requirement: Display reports whether the pointer spans the panel

The display plugin ABI SHALL let a display report that its window shows the whole panel, so the mouse and the cursor live on the panel. The host SHALL read this capability only when the plugin's info size covers it, treat it as off otherwise, and expose it to the page as `display.pointerSpansPanel`.

#### Scenario: Older plugin without the field
- **WHEN** a display plugin built against an earlier ABI reports an info size that does not cover the capability
- **THEN** the host treats the capability as off and the plugin keeps working unchanged

#### Scenario: Display with the capability
- **WHEN** the selected display sets the capability on its 3D path
- **THEN** the page's host info reports `display.pointerSpansPanel` as true

### Requirement: Automatic cursor style

The runtime SHALL support the cursor styles `system`, `ring`, `ring-dot`, `arrow` and `auto`, with `auto` as the default. `auto` SHALL resolve to `arrow` while the view is stereo on a display whose pointer spans the panel and to `system` otherwise. The runtime SHALL re-resolve on every view switch and send only the resolved style to the host, which hides the OS cursor only while it is not `system`.

#### Scenario: Ordinary desktop display
- **WHEN** an app without a cursor option runs on a display without the capability
- **THEN** the style resolves to `system` and the OS cursor stays visible

#### Scenario: 3D panel in stereo
- **WHEN** an app without a cursor option runs in stereo on a display with the capability
- **THEN** the style resolves to `arrow` and the host hides the OS cursor over the window

#### Scenario: Switch to 2D view
- **WHEN** the view switches from stereo to 2D on a display with the capability
- **THEN** the style resolves to `system` and the host shows the OS cursor again

#### Scenario: Explicit style wins
- **WHEN** an app or a launch parameter selects `system`, `ring` or `ring-dot`
- **THEN** that style is used on every display and view

### Requirement: Arrow scene cursor

The `arrow` style SHALL draw a procedurally generated black arrow with a white outline and a soft shadow as a scene object seen by both eyes, with its hotspot at the tip, parallel to the panel, about 12 mm tall on the panel and drawn on top of the scene. It SHALL ship no image file.

#### Scenario: Over nothing
- **WHEN** the mouse ray hits no interactive target
- **THEN** the arrow's tip lies on the panel's glass plane under the pointer

#### Scenario: Over a target
- **WHEN** the mouse ray hits an interactive target
- **THEN** the arrow's tip sits at the hit point moved 2 mm toward the viewer

#### Scenario: Click and idle
- **WHEN** the mouse button is pressed, or the mouse stays still for 2 s
- **THEN** the arrow pulses from 0.8 to full size over 0.2 s, or hides until the mouse moves again

### Requirement: Whole-panel mouse mapping

When the display's pointer spans the panel, a real mouse in stereo SHALL map the whole window to the whole panel through the centre eye. Without the capability the runtime SHALL keep mapping a real mouse in stereo to the eye half under the pointer.

#### Scenario: Pointer at the window's left third
- **WHEN** a real mouse at 30% of the window width moves in stereo on a display with the capability
- **THEN** the pick ray passes through 30% of the panel width from the centre eye

#### Scenario: Display without the capability
- **WHEN** a real mouse moves in stereo on a side-by-side display without the capability
- **THEN** the pick ray uses the eye whose half is under the pointer, as before

### Requirement: Cursor setting and launch parameters

The control panel's app Cursor setting SHALL offer Auto, System, Ring, Ring with dot and Arrow, with Auto as the default, and SHALL preserve a saved explicit choice. Launch parameters SHALL accept `auto` and `arrow`. A packaged build or export without a cursor parameter SHALL use `auto`.

#### Scenario: Fresh workspace
- **WHEN** no cursor preference has been saved
- **THEN** the setting shows Auto and runs receive `auto`

#### Scenario: Packaged build
- **WHEN** a packaged app starts without a cursor launch parameter
- **THEN** the runtime uses `auto`
