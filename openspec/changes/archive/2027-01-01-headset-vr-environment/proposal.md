# Proposal

## Why

A Headset VR app shows a fixed background. People need to pick a flat Color for it from the Build Display, and see the choice in the headset at once. HDR panoramas were considered and deferred: they add launch time and app size.

## What Changes

- Add an Environment section under Output for Headset VR apps with a Color swatch; with one type there is no View type select.
- Keep the choice as a Headset-only portable value, and apply it to Run, Build and Publish.
- During an eligible Headset Run, change the Color live through the existing settings channel and confirm it from a drawn frame.
- Draw the Color behind app content in both eyes, and in the headset photo, without touching app backgrounds, lighting or the session.
- An app.json saved with an HDR choice by a test build still opens, as Color.

## Capabilities

### Modified Capabilities

- `control-panel`: Environment control, saved intent and live confirmation.
- `platform-targets`: Headset stamp and runtime drawing.

## Impact

Runtime renderer, panel settings service, Apps settings UI. No Desktop or Browser change, no new assets.
