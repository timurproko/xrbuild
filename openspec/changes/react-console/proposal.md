## Why

The status bar, console drawer and rebuild dialog are built from HTML strings and hand-patched DOM on every panel page. As the console grows, React components keep each view small and let the panel finish moving to one view technology.

## What changes

- Draw the shared status bar, the console drawer (Jobs, Logs and Debug tabs) and the rebuild and update dialog with React.
- Load the views on every panel page through the React import map, and delete the string rendering they replace.
- Keep every DOM id, class and data attribute, the console API and the contributed tab slots.

## Capabilities

### Modified capabilities
- `control-panel`: The shared status bar and console drawer keep their behavior while their views move to React.

## Impact

Control panel UI modules, the panel's HTML pages (import map) and browser tests that build their own pages. No API or plugin contract changes; people notice no change.
