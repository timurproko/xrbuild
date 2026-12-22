## Context

`design-system.css` already held colour variables, but most other values were literals, and its stylesheet carried rules for individual pages.

## Decisions

- **Tiers.** Primitives hold raw values with the original hexes. Semantic tokens are the only layer that differs per theme, in the light, dark and `prefers-color-scheme` blocks. Aliases point only at semantic tokens, so a script that reads `--accent` keeps working.
- **Snap to the scale.** Spacing up to 24px, type sizes, radii and opacities move to the nearest step, ties to the larger. Geometry-coupled offsets (a slider thumb's negative margin, padding that reserves room for an icon) stay literal, as do values inside functions.
- **Guard.** `design-tokens.test.ts` scans the panel stylesheets and flags colour, radius, shadow, z-index, duration and font-size literals outside `:root` and `:host` token blocks.
- **Pinned stylesheets.** The prerequisite setup view pins the hashes of the stylesheets it uses; they are re-pinned for the new text.
- **JS.** `design-system.js` reads `--xrb-duration-medium` and `--xrb-ease-emphasized` for the height transition, and uses no animation without a document.

## Risks

Snapped values change layout by a few pixels; before and after pictures of every panel page cover this.
