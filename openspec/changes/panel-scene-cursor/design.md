## Context

The runtime already draws a stereo-correct scene cursor (`MouseCursor`, ring and ring-dot) through the two off-axis eye
cameras of `StereoRenderer`. The host hides the OS cursor over the client area when the page's style is not `system`
(`hideCursor`). Display plugins describe themselves through the append-only, size-prefixed `XrbDisplayInfo`; they have
no render, overlay or cursor hook, and the page is not told which kind of display it runs on.

A reference 3D-panel application shows the wanted look and behaviour: a black arrow with a thick white outline and a
soft shadow, tip hotspot, parallel to the panel, about 12 mm tall, always on top, on the glass when over nothing and
2 mm in front of a hit target, a 0.8 to 1 click pulse over 0.2 s, hidden after 2 s idle.

## Goals / Non-Goals

**Goals:** a correct cursor on a woven panel with no app or launch parameter; picking under the physical pointer;
no change on ordinary desktop displays; no image asset.

**Non-Goals:** forwarding wheel, right button or mouse-leave from the host; a hover sprite or drag state; changing the
ring styles; any vendor-specific code in core.

## Decisions

1. **Capability, not product.** `int32_t pointer_spans_panel` is appended to `XrbDisplayInfo`, ABI minor 1.2. The host
   reads it only when `info.size >= offsetof(...) + sizeof(int32_t)`; otherwise it is 0. Host info carries
   `display.pointerSpansPanel` (boolean). The built-in desktop display and display fallback never set it.
2. **Style policy.** `CURSOR_STYLES = system | ring | ring-dot | arrow | auto`, default `auto`.
   `resolveEffectiveStyle(style, { stereo, pointerSpansPanel })` returns `arrow` for `auto` when both are true and
   `system` otherwise; explicit styles pass through. The runtime resolves at start and in `onView`, sets the canvas
   CSS cursor and calls `host.setCursorStyle(resolved)`. The host whitelists `arrow` and keeps
   `hideCursor = !mouse || style != "system"`; `auto` never reaches the host.
3. **Procedural arrow.** Drawn once into a 256×256 `CanvasTexture` with `Path2D`: a soft blurred shadow, a thick white
   stroke, a black fill. A unit quad is offset so the tip sits at the object origin. Material: `depthTest:false`,
   `depthWrite:false`, `renderOrder 1000`, premultiplied alpha. Orientation comes from the panel (parallel to the glass,
   not billboarded); height 12 mm × `panel.scale`.
4. **Placement.** Over an interactive hit (`interactor.pointer.world`) the arrow sits at the hit moved 2 mm × scale
   toward the centre eye; otherwise on the glass plane z=0 at the centre-eye ray's intersection; while dragging at the
   drag point. Shown on move, hidden after 2 s idle (a per-style default; ring keeps 3 s); a click scales 0.8 to 1
   over 0.2 s, ease-out.
5. **Whole-panel mapping.** In `bindMouse`, `eyeHalf = stereo && !hand && !display.pointerSpansPanel`. With the flag the
   window's u maps to panel u through the centre eye, as emulated hands already do.
6. **2D view.** Stereo off resolves `auto` to `system`; the host's mono mapping is already 1:1.
7. **Control panel.** The Apps Cursor setting lists Auto (default), System, Ring, Ring with dot, Arrow; saved explicit
   choices are preserved; launch parameters accept `auto` and `arrow`. Packaged builds pass no parameter and get `auto`.

## Risks / Trade-offs

- Not observable here on a real woven panel: the mapping bug and the arrow's look on the device are verified by the
  maintainer with an on-device checklist (left edge, centre, right edge, over a target, 2D view, packaged build).
- If the OS arrow looks distorted in 2D view on the panel, `auto` can resolve to `arrow` whenever the flag is set; one
  line in the resolver.
- Changing the default to `auto` is a public default change; on displays without the capability it resolves to
  today's `system`.
- An older host ignores the new field and an older plugin leaves it 0: both fall back to today's behaviour.

## Migration Plan

No migration. Apps with an explicit cursor keep it; apps without one get `auto`. A saved panel setting is preserved.
