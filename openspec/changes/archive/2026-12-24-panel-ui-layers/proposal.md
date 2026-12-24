# Proposal

## Why

The panel's `ui/` folder mixed the design system, feature code, state and page scripts in a few flat folders, so a design-system file could import a feature and nothing stopped it. Views called plugin-model rules directly, views read whole stores, and four controllers (`apps/detail.js`, `apps/run-params.js`, `apps/workflow.js`, `design-system.js`) each held several responsibilities in one file.

## What Changes

- `ui/` is organised in layers, lowest first: `shared`, `design-system` (components, composites, enhancers), `services`, `state`, `features` (apps, plugins, settings, hands, console, shell, calibration, debug), `pages` and `gallery`. A test fails when a file imports a higher layer.
- The gallery folder is `ui/gallery/`, so it is not confused with the design system.
- Plugin-model rules used by the Plugins page and the plugin settings form move into feature modules (`plugin-view`, `plugin-config-view`); the sidebar rows select their own drag mark instead of reading the whole drag state.
- The four large controllers are split into one module per responsibility, and `design-system.js` into one file per enhancer. Each keeps its old path as an entry that re-exports.
- The Hands adjustment, post-processing and layer editors take their data from their own stores (the adjustments and layer stores), not from data-attribute lookups and hidden helper nodes.
- `docs/ui-components.md` states the folder layers and one naming rule. Existing CSS class names and the DOM contract stay.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `module-boundaries`: the panel UI layers import only downward.

The `control-panel` and `hands-module` specs only have their folder paths renamed (`ui/react/...` to `ui/design-system/...` and `ui/features/hands/`); no requirement changes.
