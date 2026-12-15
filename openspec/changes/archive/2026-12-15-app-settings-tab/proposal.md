# Proposal

## Why

Apps need to expose their own preferences, such as a lighting theme or a sound level, without each app building settings UI or the panel knowing what a preference does. The panel should generate controls from the app's declaration and let app code decide how to apply the values.

## What Changes

- Add an optional typed manifest declaration for app-owned choices, toggles and bounded numbers, separate from Render and component-library settings.
- Show a single generic **App** tab for the selected app only when it declares settings. Save edits while idle; apply changes to an active managed run temporarily, without changing the saved values.
- Expose a runtime API that reads the effective values at startup and subscribes to changes. Carry saved values into managed launches, embedded packages and published pages; published-only targets use the last published page's values.
- Keep read-only bundled apps locked and apps with no declaration unchanged. Do not modify any consumer app, Render option, native ABI or transport authority.

## Capabilities

### New Capabilities

- `app-settings`: App-owned setting declarations, generated panel controls, run-scoped edits and runtime delivery.

### Modified Capabilities

None. App-owned parameters are independent of Render and component-library settings.

## Impact

- The standalone runtime owns the data contract and app-facing reader/subscription API. The control panel uses that contract in discovery, idle saves, managed runs and build/publication staging.
- The developer guide documents declaration and consumption with a neutral example; an app-specific lighting theme is a first consumer, not a component of this change.
