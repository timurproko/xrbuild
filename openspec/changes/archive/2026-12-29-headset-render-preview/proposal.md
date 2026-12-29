# Proposal

## Why

Foveation and Render scale on a Headset app's Render tab are hard to adjust without seeing what they do. A live preview beside the settings shows each choice before it is saved.

## What Changes

- A Headset app's Render tab lays Anti-aliasing, Render scale and Foveation out in a first column, as the Pointer tab does, and draws a live preview in a second column. Under 560 px the preview sits under Foveation.
- The preview draws one eye of a plain room with Foveation's coarser edges: tiles drawn from half, quarter and eighth detail copies grow inward as the value rises.
- A dashed outline marks the frame Render scale draws: on the eye's edge at 100%, inside it below, and around a smaller eye above 100%.
- The preview follows the slider while it drags, typed values, the arrows and a Render scale pick before they are saved. Pressing it shows Foveation 0.
- A headset browser that cannot change foveation keeps the preview and the outline, draws no coarser edges and ignores presses.

## Capabilities

### Modified Capabilities

- `control-panel`: A live Render scale and Foveation preview on the Headset Render tab.

## Impact

Control-panel UI (`ui/features/settings/sections/render.tsx`, `ui/features/apps/render-preview.ts`, `ui/pages/style.css`) and two tests. Desktop apps' Render tab is unchanged.
