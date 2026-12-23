## Context

The panel's React areas drew the same icons, switches, state badges and slider rows by hand, and the Design gallery kept string copies of two components.

## Decisions

- **One folder.** Shared blocks live in `ui/react/design-system/` and are imported through its `index.ts`. They draw the finished markup, classes and data attributes the stylesheet and scripts already use.
- **Typed options.** Variant, size and tone are string unions; caller attributes pass through and win over derived ones.
- **Boundary.** A test lists what the folder may import (its own files, React, and two shared script modules) and fails on a store, feature, controller or page import.
- **Legacy classes stay.** `cursor-scale-row` and `app-setting-range-row` remain on the slider row because scripts and tests find rows by them.
- **Select stays script-owned.** It is drawn through `drawDropdown` with a hidden input and is uncontrolled.
