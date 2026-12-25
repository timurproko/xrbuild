## Why

Display → Controllers stacked the Left and Right binding lists, so a person scrolled through one long list of
menus to reach the other hand. And since controller bindings became Headset Run values, a workspace that never kept a
controller schema store saw no controller presets at all in the Headset Run presets menu: only Custom, Save preset…
and Reset to defaults.

## What Changes

- **Left** and **Right** become secondary tabs of Controllers, drawn like the status bar's console tabs: muted labels,
  the chosen one on a subtle filled pill, no underline. One hand's drawing and menus show at a time, and the browser
  keeps the chosen hand. A platform that declares one side shows that side with no tabs.
- A new design-system block, `SecondaryTabs` with the `xrb-secondary-tabs` styles, draws such a switch for any
  section with a few views of one kind, and the design gallery shows it.
- The Headset Run presets menu always lists the three shipped controller schemas, Default, Left-handed mirror and
  Trigger only, as built-in Headset Run presets before the workspace's own. Each carries that schema's bindings with
  the block's default values. They are read-only: chosen or duplicated, never renamed, deleted, reordered, overwritten
  or named again.
- The once-only copy of a workspace's saved controller schemas no longer copies the shipped three, which are listed
  already.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `controller-mappings`: Controllers shows Left and Right as secondary tabs; the shipped schemas are built-in Headset
  Run presets; the once-only copy skips them.
- `control-panel`: a secondary tab strip marks its choice with a filled pill instead of the shared underline.

## Impact

- `packages/control-panel/ui/design-system/` (component, styles, `DESIGN-SYSTEM.md`) and the design gallery.
- `packages/control-panel/ui/features/settings/sections/controllers.tsx`, `ui/features/hands/controller-mapping.js`,
  `ui/features/apps/run-params*`, `ui/features/apps/run-presets.js`, `ui/features/shell/preset-menu.js`.
- `packages/control-panel/src/portable-run-builtins.ts` (new), `portable-run-store.ts`, `run-operation-snapshot.ts`,
  `controller-presets-copy.ts`.
- `README.md` and `docs/controller-mappings.md`.
- No stored file changes shape. The built-in presets are never written to the workspace's preset library.
