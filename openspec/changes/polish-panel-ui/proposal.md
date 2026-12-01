## Why

Browser preview status bars obscure app content, plugins can show Settings with no visible controls, and Debug's bug glyph does not represent its diagnostic charts.

## What Changes

- Browser preview runtime status notices reuse shared dismissible bottom-right toasts without changing app styles or standalone runtime dependencies.
- Plugins omit Settings when every field is hidden or no controls exist.
- Debug uses a shared line-chart icon in the Plugins list, plugin header and navigation.

## Capabilities

### Modified Capabilities

- `control-panel`: preview notifications and plugin presentation.

## Impact

Runtime notice delegation, preview document injection, shared toast shadow-root support, plugin settings visibility and Debug icon rendering. No device activation, native changes, private workspace edits or dependency changes.
