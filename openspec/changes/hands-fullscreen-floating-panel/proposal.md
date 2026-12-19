# Proposal

## Why

In fullscreen the open side panel docked as a column that narrowed the view and took the whole right side, like the regular sidebar. Fullscreen wants a lighter design: a panel over the view.

## What Changes

- In fullscreen the open side panel floats over the right edge of the view, below the top-right buttons, at its saved width and as tall as its content. The view keeps the full screen.
- The regular (non-fullscreen) Hands layout does not change.

## Capabilities

### Modified Capabilities

- `hands-module`: Side panel in fullscreen.

## Impact

`hands.css` fullscreen rules, one browser test, the Hands guide and the re-pinned audited setup resources.
