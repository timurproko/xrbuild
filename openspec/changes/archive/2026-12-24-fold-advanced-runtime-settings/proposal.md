# Proposal

## Why

A plugin's rarely changed runtime settings, such as a hand tracker's calibration file path and interaction area, could
only be grouped under a section heading that is always open, so they took space at the top level of its settings card.
A publisher's configuration already folds such fields under a collapsed Advanced control. Runtime settings could not:
the manifest refused `advanced` on them.

## What Changes

- A plugin's runtime `settings` field may set `advanced: true`, as a `config` field may. Panel settings still refuse it.
- The plugin's settings card, on the Plugins page and on the Settings page, draws a section's advanced runtime settings
  in a collapsed Advanced disclosure at the end of that section, with no divider line above it, as a publisher's
  configuration draws its Advanced. Opened, it lays the fields in the card's two columns.
- The folded fields stay in the runtime settings form, so a change to one saves at once like any other runtime setting.

People will notice the Advanced disclosure only on a plugin that marks settings advanced; no saved value changes.

## Capabilities

### Modified Capabilities

- `control-panel`: plugin runtime settings may be folded under a collapsed Advanced at the end of their section of the settings card.

## Impact

`src/plugin-manager.ts`, `ui/features/plugins/plugin-settings.tsx`, `ui/pages/style.css` and its pin in `src/prerequisite-resources.ts`,
their tests and `PLUGIN-MANAGER.md`. A plugin that wants its fields folded changes its own manifest after this merges.
