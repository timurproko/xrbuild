# Proposal

## Why

The panel draws the same dialog, progress, setting, menu and name-editor patterns in several places, each with its own copy of the markup. A change to the corner close button, the progress button order or the way a boolean setting reads has to be made in each copy, and the copies have drifted.

## What Changes

- `ui/react/composites/` holds composites built on the design-system primitives: Dialog (header with the corner close button), ProgressDialog and ProgressStatus, FormField and PropertyField, Menu, MenuItem, MenuLink, Popover, SearchField, EmptyState and NameEditor. Behaviour lives in hooks (`useAutoclose`, `useFloatingMenu`, `useNameEditor`).
- The ask, Hands adjust and icon studio dialogs, both progress dialogs and the status headers of the setup checklists and Session closed draw through them.
- One renderer, PropertyField, draws a declared setting for the plugin settings, the Hands post-processing form and the App and library cards. A boolean setting is a switch that names On and Off.
- Both progress dialogs share one button order: Cancel, Retry, Restart, Close.
- Autoclose on finish is one setting, `panel.progressAutoclose`. The older `panel.rebuildAutoclose` value is copied to it once when the surviving key holds none, then removed.
- One NameEditor serves the Apps sidebar and `mountNameEditor()`, which keeps its export and options.
- The design gallery gains a composites case with every state.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the composites, the progress dialog order, the shared Autoclose setting, the boolean setting look and the composites import boundary.
