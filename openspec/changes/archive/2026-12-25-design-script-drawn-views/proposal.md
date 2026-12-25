## Why

Toasts, context menus, the preset menu, the page Loading card, the Desktop setup checklist, the error dialog and the
controller map were still drawn by plain scripts, so the Design library could only describe them and not draw what the
panel draws.

## What Changes

- Add React composites to `ui/design-system/composites/`: `Toast`, `ContextMenu`, the preset menu parts (`PresetMenu`,
  `PresetList`, `PresetNotice`, `PresetActions`, `PresetSave`), `Loading` with `ReloadingBar`, `Dependencies` and
  `ErrorDialog`; draw the controller map with a `ControllerMap` component.
- Keep the scripts' calls (`toast()`, `closeToast()`, `listenForToasts()`, `mountPresetMenu()`, `showErrorDialog()`,
  `mountControllerMap()`) and their ids, classes and data attributes; the scripts keep state and timing and draw through
  the components.
- Each component has a Design library page that draws the component the panel uses, with every state.

The prerequisite setup view (pinned bytes) and the preparation card (served before React loads) stay as they are. There is
no visible change in the panel.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the notices, menus and setup views that scripts drew are drawn by design-system React components.
