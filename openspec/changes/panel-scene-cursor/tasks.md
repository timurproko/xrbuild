## 1. Display capability in the plugin ABI and host

- [x] 1.1 Append `pointer_spans_panel` to `XrbDisplayInfo`, bump ABI minor to 1.2 and document the field.
- [x] 1.2 Read the field in the host only when the plugin's info size covers it, expose `display.pointerSpansPanel` in host info and whitelist `arrow` in the cursor style setter.
- [x] 1.3 Type `display.pointerSpansPanel` in the runtime host interface.

## 2. Cursor styles arrow and auto

- [x] 2.1 Add `arrow` and `auto` to the cursor styles, make `auto` the default and add `resolveEffectiveStyle` with a resolution-table test (desktop, panel stereo, panel 2D, fallback, explicit styles).
- [x] 2.2 Resolve at start and on every view switch, set the canvas cursor and send the resolved style to the host, with a managed-cursor test.

## 3. Procedural arrow scene cursor

- [x] 3.1 Draw the arrow procedurally into a canvas texture and render it as a tip-anchored, panel-parallel quad about 12 mm tall, on top of the scene.
- [x] 3.2 Place it on the glass or 2 mm in front of a hit target, pulse on click and hide after 2 s idle, with tests; allow the style to change at run time.
- [x] 3.3 Check the arrow's look in a browser screenshot.

## 4. Whole-panel mouse mapping

- [x] 4.1 Map a real mouse in stereo through the centre eye across the whole panel when the display's pointer spans the panel, with a test, keeping the eye-half tests unchanged.

## 5. Control panel cursor setting

- [x] 5.1 Add Auto (default) and Arrow to the Apps Cursor setting and accept them in launch contexts and parameters, with tests and fixtures.
- [x] 5.2 Update `docs/embedded-extensions.md` and the SDK and React notes for the new default.

## 6. Stereo display plugin reports the capability

- [ ] 6.1 In the private workspace, set the capability on the stereo display plugin's 3D path and note it in the plugin's docs, in a paired workspace pull request.
