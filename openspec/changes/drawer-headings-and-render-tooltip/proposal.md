## Why

Two more small look fixes for the control panel's header and Apps page. Once a tall drawer leaves the Apps list no
scrolling of its own, its section headings stuck mid-page over its cards. The header's render rate was titled App render
rate on Apps and View render rate on Hands, where a short Rendering reads better beside the hand-tracking rate.

## What Changes

- While the Apps list has no scrolling of its own, its section headings scroll with their cards; while it is pinned they
  stick at its top as before.
- The header's render-rate tooltip reads Rendering on Apps and Hands; Hands keeps the frame time on its second line.
- The requirement for content under the drawer also records the main scrollbar's gaps, fixed earlier in this pull request.

## Capabilities

### Modified Capabilities

- `control-panel`: content under the drawer keeps its closed look, and the render rate is named Rendering.

## Impact

One rule for the Apps list in `pages/style.css`; the render-rate tooltip in `features/apps/debug.js`,
`features/apps/header-rates.js`, `pages/hands.ts` and the Design section's Stat page. No data, routes or settings change.
