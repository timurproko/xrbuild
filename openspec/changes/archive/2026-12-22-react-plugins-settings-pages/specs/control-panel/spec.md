## ADDED Requirements

### Requirement: React Plugins and Settings pages

The Plugins page (installed plugin list, plugin detail, switches and configuration fields) and the Settings page (filter sidebar, settings content and Theme) SHALL be drawn by React components that share the sidebar list components of the Apps page, preserving existing DOM ids, classes, data attributes and user-facing behavior. Plugin panel extensions SHALL keep their DOM mount contract and API version.

#### Scenario: Plugins page opens
- **WHEN** the Plugins page opens with installed plugins
- **THEN** the list, sort menu, detail, switches and configuration forms show as before and saving a setting or configuration works as before

#### Scenario: Settings page opens
- **WHEN** the Settings page opens
- **THEN** the filter sidebar, each plugin's settings and Theme show as before and a Theme change applies at once

#### Scenario: Unsaved configuration survives a redraw
- **WHEN** a configuration field is edited and the page is drawn again
- **THEN** the typed value stays and the plugin shows Not saved until saved
