# Proposal

## Why

Small control-panel tweaks grouped in one pull request. A plugin's boolean settings were checkbox rows spanning the whole settings card, unlike the panel's other switches. Render's section holding Sync render with tracking and its three rate steppers was headed Adaptive FPS, which says more than a heading needs. A running source export's dialog was titled Exporting source, and closing that dialog left nothing on the page saying the export still ran, while a rebuild or an Update shows its label and a spinner in the status bar.

## What Changes

- A plugin's boolean setting is drawn as the design system's On/Off switch under its label, with its hint below, in one column of its settings card like the other fields. It is still a checkbox input with the same name, so values and defaults save as before.
- Render's Adaptive FPS section is headed FPS. Its settings, their keys and its layout do not change.
- A running source export's progress dialog is titled Exporting; its message and the finished and failed titles stay.
- While a source export is queued or running, the status bar shows `Exporting...` with a spinner, as it shows `Rebuilding...` and `Updating...`, also after the export's dialog is closed. It takes no maintenance item's place.

People will notice the switches, the shorter heading and title, and the status bar label during an export. No saved value changes.

## Capabilities

### Modified Capabilities

- `control-panel`: Render's section is headed FPS; a running source export is titled Exporting and shows `Exporting...` in the status bar.

## Impact

`ui/features/plugins/plugin-settings.tsx`, `ui/pages/style.css` and its pin in `src/prerequisite-resources.ts`, `ui/features/settings/sections/render.tsx`, `ui/features/apps/header.js`, `ui/features/console/status-bar.js`, `ui/features/console/status-bar.tsx`, their tests, `README.md`, `docs/debug.md`, `docs/embedded-extensions.md` and `ui/design-system/DESIGN-SYSTEM.md`.
