## Why

The status bar's reload notice is longer than it needs to be, and its spinner is smaller than the adjacent text.

## What changes

- Use `Reloading...` in both the mounted status bar and the startup handoff.
- Keep the console labels' text size and size the spinner to that text.

## Capabilities

### Modified capabilities

- `control-panel`: shorten the notice without changing when it shows.
