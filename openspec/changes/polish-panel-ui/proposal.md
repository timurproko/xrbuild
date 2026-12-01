## Why

Browser preview status bars obscure app content, plugins can show Settings with no visible controls, and Debug's bug glyph does not represent its diagnostic charts.

## What Changes

- Browser preview runtime status notices reuse shared dismissible bottom-right toasts without changing app styles or standalone runtime dependencies.
- Plugins omit Settings when every field is hidden or no controls exist.
- Debug uses the chosen zigzag emoji (Part Alternation Mark) through the shared manifest-glyph rendering in the Plugins list and plugin header; navigation stays plain text like the other pages.
- Hands removes Monitor from View, the Monitor resolution controls and the unused overlay, while retaining saved-settings compatibility.

## Capabilities

### Modified Capabilities

- `control-panel`: preview notifications and plugin presentation.
- `hands-module`: a smaller reference scene without monitor controls.

## Impact

Runtime notice delegation, preview document injection, shared toast shadow-root support, plugin settings visibility and Debug icon rendering. No device activation, native changes, private workspace edits or dependency changes.
