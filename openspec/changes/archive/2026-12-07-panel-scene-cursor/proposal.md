## Why

On a woven 3D panel the operating system's arrow is drawn into the woven picture, so it looks broken, and packaged
builds fall back to it because the runtime default cursor style is `system`. In stereo a real mouse is also mapped to
one eye's half of the side-by-side page, so on a panel whose window shows the whole panel, picking and the scene
cursor probably land away from the physical pointer (about `2·x mod 1`; not yet observed on the device).

## What Changes

- Display plugin ABI 1.2 appends a neutral capability `pointer_spans_panel` to `XrbDisplayInfo`: the window shows the
  whole panel, so the mouse lives on the panel and the OS pointer is not part of the 3D picture. The host reads it
  only when the plugin's `size` covers it, so older plugins keep working, and exposes it as `display.pointerSpansPanel`.
- The runtime gains two cursor styles: `arrow`, a procedural scene arrow drawn by both eye cameras, and `auto`, the new
  default, which resolves to `arrow` in stereo on a display with the capability and to `system` otherwise. The
  runtime re-resolves on every view switch and sends the resolved style to the host, which hides the OS cursor only
  while that style is not `system`.
- With the capability set, a real mouse maps the whole window to the whole panel through the centre eye. Without it
  the current eye-half mapping and its tests stay unchanged.
- The control panel's Cursor setting and launch parameters gain Auto (default) and Arrow; packaged builds and exports
  get the right cursor with no parameter.
- The private workspace's stereo display plugin sets the capability on its 3D path, in a paired workspace pull request.

Decisions taken on the analysis' recommendations, open to the maintainer's overrule:
- The arrow is drawn procedurally into a canvas texture; no image asset is copied or shipped.
- In 2D view on the panel `auto` resolves to `system` (the OS arrow).
- `auto` becomes the default for all apps; on displays without the capability nothing changes.
- `ring` and `ring-dot` stay available as explicit options.

## Capabilities

### New Capabilities

- `scene-cursor`: the cursor style policy (styles, `auto` resolution, OS cursor hiding), the arrow's look and
  placement, the display capability and the whole-panel mouse mapping.

### Modified Capabilities

None.

## Impact

- `native/plugin-sdk/include/xrb_plugin.h` (ABI minor 1.2), `native/host/src` (`main.cpp`, `cef_client.h`,
  `host_info.cpp`).
- `packages/runtime/src`: `cursor-style.ts`, `host.ts`, `interaction/core/cursor.ts`, `index.ts`.
- `packages/control-panel`: `app-settings.ts`, `launch-context.ts`, `launch-parameters.ts`, `ui/pages/app.js`, fixtures.
- Tests in `packages/runtime`, `packages/sdk`, `packages/react`, `packages/control-panel`; docs
  `docs/embedded-extensions.md` and the display plugin ABI notes.
- Private workspace: the stereo display plugin's `open()` 3D path and its notes (separate repository and PR).
- The unpushed live-updates work also edits `native/host` (`host_config.cpp`, `main.cpp`) and the control panel's
  `ui/pages/app.js` and `app-settings.ts`; a rebase will meet it there.
