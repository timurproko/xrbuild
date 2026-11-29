# Design

## Context

The host forwards keys to the page only when the app's inputs include Keyboard; Escape is the single exception. In 3D mode the page canvas is two eyes wide and a plain DOM element is seen by one eye only. The SDK already lazy-loads its own return control into an app. Packagers receive checked snapshots of the runtime, the app and the selected plugins, and a package starts from `xrb-app.json`. The debug module change provides the card library as a standalone dependency-free module and stores presets in the workspace.

## Goals / Non-Goals

**Goals:** the shortcut works in every hosted app; the overlay costs nothing until first shown; the overlay is readable in 2D and 3D; packages behave like runs.

**Non-Goals:** editing or interacting with cards in the app; free-floating cards; browser-only runs.

## Decisions

### 1. The host owns the shortcut

The host config gains `debug: { shortcut, module, preset }`. When present, the host matches the shortcut in its window key handling beside Escape, swallows it and sends a `debug` toggle message to the page. Without `debug` in the config nothing is matched. A shortcut is one key with at least one of Ctrl or Alt, or a single function key; Escape and bare keys are rejected when saved.

Rejected: handling the keys in the page. It would not work in apps without Keyboard input and would let an app swallow the shortcut.

### 2. The overlay lives in the SDK and reuses the card library

On the first toggle the SDK imports the card library from `debug.module`, mounts the preset's cards into a container above the canvas and watches the preset's topics. Hiding the overlay stops watching. The container ignores pointer and hand input, so the app keeps receiving it. Cards are read-only.

Layout is a docked sheet using the board's card order and relative widths: top and bottom dock full width, left and right dock as a column, fill covers the view. Background opacity applies to card surfaces; size scales the sheet.

### 3. 3D placement

In stereo the container is mounted twice, one per eye half of the page, at the same relative position, so both eyes see the sheet at screen depth. Both mounts share one data subscription. A switch between 2D and 3D rebuilds the placement. Rejected: drawing cards into a WebGL texture, which would require a second renderer for every card.

### 4. Overlay options belong to the preset

A preset gains `overlay: { position, opacity, size }` with defaults top, 0.7 and medium. The Debug page's side panel gains an Overlay tab that edits them and shows the configured shortcut. Presets saved before this change read with the defaults.

### 5. Shortcut setting

The debug plugin declares the shortcut as a panel setting of a new `shortcut` type: a field that records the next key combination pressed. The value is stored with other plugin settings and applies to the next app start.

### 6. Runs and packages use the same configuration

For a run, the panel resolves the app's preset and passes `debug` with the module served from the panel. For a package, the packager snapshot adds the card library and the shared chart library files under the app's package folder and writes the resolved preset, shortcut and relative module path into `xrb-app.json`. When the app resolves to None, `debug` is omitted and no library files are copied, so the package contains no debug code.

## Risks / Trade-offs

- A package shows diagnostics to anyone who knows the shortcut: accepted at review; None removes it per app.
- The shortcut shadows the same combination inside an app: it is configurable and documented.
- Two DOM mounts in 3D double layout work: cards update at most four times a second and only while visible.

## Migration Plan

Existing presets gain default overlay options on read. Existing packages are unaffected until rebuilt.
