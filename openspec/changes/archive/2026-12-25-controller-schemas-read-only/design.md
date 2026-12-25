## Context

Headset Run presets are the one preset system for the Headset settings block, controller bindings included. The controller
mapping store in config/controllers/mappings.json still had write routes from the time its own preset menu existed. No panel
page calls them now, and the usage count served only that menu.

## Decision

The panel reads the store and never writes it. The write routes, their helpers, the lock and temp-file writer, the usage
count and the controller-mappings-changed event are removed. GET /api/controllers/mappings stays, without the usage count.

## Risks

- A store changed by hand must be read again at the next preview load or build; no cache holds it past one load.
- A workspace that edits schemas outside the panel now needs to edit the file directly.
