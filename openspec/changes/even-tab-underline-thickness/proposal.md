## Why

At a fractional display scale, such as Windows 150% with 125% browser zoom, the selected-tab underline is drawn one device pixel thick on some tab bars and two on others. A 1px filled box covers one or two device rows depending on where its tab bar lands, so the Runtime and App section tabs can look thinner or thicker than Active and Run.

## What Changes

- Draw the shared selected-tab underline as a border whose width snaps to whole device pixels: 1px rounded to the nearest device pixel, so one row at 100% and 125% and two from 150% to 200%.
- Keep its colour, rounded ends, divider alignment, position and motion unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: The shared tab and search indicator keeps one device-pixel thickness on every tab bar at any display scale.

## Impact

One shared design-system rule changes, so every tab bar and search underline in the panel follows it. At 100% and 200% nothing changes. At fractional scales underlines that showed one or two rows by position now show the rounded thickness everywhere.
