# Proposal

## Why

Render's Adaptive FPS section already puts its three number steppers (Render, Tracking and Rate step) side by side in the column beside the Sync render with tracking switch. Every other switch in the Runtime and App cards takes a whole column of its own: Fullscreen and Camera in General, Overlay and Close button in Debug, and an app's own switches such as Sound effects and Ambient sound. Those switches are narrow, so each leaves most of its column empty. The panel needs one standard way for switches and number steppers to share a column, two or three to it, used on every card.

## What Changes

- Add a compact-field layout to the design system: `.xrb-compact-fields` in `design-system.css` lays two or three switches or number steppers in one column of a settings or field grid in equal cells, and wraps the last onto the next line when the column is too narrow, instead of clipping it.
- Add the `CompactFields` and `packFields` React primitives. `packFields` lays out a grid's fields in order and puts each run of consecutive switches and steppers two or three to a column (four make two pairs, never three and one alone); a lone switch and every dropdown, slider or text field keep a column of their own.
- Use it on every card: Runtime General (Fullscreen and Camera share the column under Display), Debug (Overlay and Close button share the column beside Presets), Render (its switches, and the Adaptive FPS steppers, which used their own three-column grid) and the App card's own sections (for example Sound effects and Ambient sound beside Master volume).
- Drop the `.xrb-field-switches` row and the `.governor-steppers` grid it replaces, and the `groupSwitches` flag of the General model.
- Show compact fields in the Design gallery (React blocks, Controls) and add the Camera switch to the gallery's Runtime sample.

People will notice that switches sit two or three to a column on Runtime General, Debug, Render and the App card. No setting, value or saved choice changes.

## Capabilities

### Modified Capabilities

- `control-panel`: switches and number steppers share a settings column two or three to it; Fullscreen and Camera share Display's column.

## Impact

`ui/design-system/design-system.css`, `ui/pages/style.css`, `ui/design-system/components/compact-fields.tsx` and its `index.ts`, the General, Debug, Render and App sections in `ui/react/sections/`, `ui/features/apps/run-params.js`, `ui/state/types.ts`, the gallery cases in `ui/design-system/`, the pinned setup resources in `src/prerequisite-resources.ts`, `ui/design-system/DESIGN-SYSTEM.md` and `README.md`.
