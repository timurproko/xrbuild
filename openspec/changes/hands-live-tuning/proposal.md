## Why

Hands currently persists edits before delivering them and its viewport DISPLAY switches affect only the preview. A person tuning a managed desktop app needs immediate independent skeleton/mesh controls without modifying that app's preset.

## What Changes

- Add a volatile run-bound Hands editor seeded from the app's launch snapshot, independent of the selected workspace preset.
- Deliver adjustment, mesh-layer and drawing changes through existing acknowledged runtime contracts; keep drawing overrides outside saved portable profiles.
- Retire overrides and pending edits on run boundaries, restore the ordinary idle editor, and identify the launch preset through its locked icon-only control's accessible name without another header indicator or tab-row movement.
- Keep acquisition fixed to its launch source and viewport reference-scene controls local; no automatic device switching, capture or installation.
- Align the app's preset choices with the Hands menu and resolve legacy Default/unset references to its first visible preset without rewriting saved settings.

## Capabilities

### Modified Capabilities
- `hands-module`: runtime-only tuning of the current app, independent DISPLAY visibility and idle compatibility.
- `control-panel`: matching app/Hands preset choices, order and legacy-reference fallback.

## Impact

Control-panel Hands routes/UI and the shared runtime profile envelope/rendering consumer. No native ABI, private plugin implementation, package payload or persistent-state schema changes.
