## Why

The control panel's visual values lived in many places: colours, radii, shadows, z-indexes, durations and font sizes were literals spread over ten stylesheets and one script, so changing a look or adding a theme meant editing component rules. The shared design system needs one source of truth that a theme can remap.

## What Changes

- `design-system.css` defines three token tiers: primitive tokens (palettes, spacing, type, radii, shadows, opacity, durations, easing, z-index layers), semantic tokens mapped per light, dark and system theme, and component tokens only where semantic ones fall short.
- The names used before (`--bg`, `--surface`, `--fg`, `--muted`, `--line`, `--accent`, `--ok`, `--warn`, `--err` and the rest) stay as aliases of the semantic tokens.
- The panel stylesheets and the shared height transition in `design-system.js` use tokens instead of literals. Values that were off the scale snap to the nearest step, so spacing, type sizes and radii shift by a few pixels in places.
- Rules in `design-system.css` that named one page's classes moved to that page's stylesheet.
- A test fails on a new literal colour, radius, shadow, z-index, duration or font size outside token definitions.
- The design gallery gets a Design tokens case, and `DESIGN-SYSTEM.md` documents the tiers.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the shared design system is defined by tiered tokens, guarded against literals, and shown in the gallery.

## Impact

People see the same panel with small spacing and size differences where values snapped to the scale. DOM ids, classes and data attributes are unchanged, and the old custom-property names still resolve. The Debug board plugin's stylesheet is unchanged.
