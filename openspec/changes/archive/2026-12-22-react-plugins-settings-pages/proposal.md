## Why

The Plugins and Settings pages build their lists, plugin details, setting forms and filters as HTML strings in the Plugins controller. React components can draw them with the same markup, so that all three pages of the panel (Apps, Plugins and Settings) are drawn by one component model.

## What changes

- Draw the Plugins page (plugin list and sort menu, plugin detail, switches, configuration fields) with React components.
- Draw the Settings page (filter sidebar, settings content and Theme) with React components.
- Share the sidebar list components between the Apps, Plugins and Settings sidebars.
- Keep the pure plugin rules (ordering, issues, configuration groups, drafts) in a model module, and the controller for loading and saving.
- Remove the HTML string rendering of these pages. Keep DOM ids, classes and data attributes.

## Capabilities

### Modified capabilities
- `control-panel`: The Plugins and Settings pages keep their behavior while their views move to React.

## Impact

Control panel UI modules, their unit tests and browser tests; no API or plugin contract changes. People notice no change.
