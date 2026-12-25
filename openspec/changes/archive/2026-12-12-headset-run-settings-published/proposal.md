# Proposal

## Why

Headset packages open the published page, but Publish currently resolves the app's non-Headset Run platform and loses the Headset Build choice. The selected inputs and controller bindings must reach that actual page, with clear re-publish guidance.

## What Changes

- Carry the selected Headset Run preset or checked Custom snapshot through Publish/Update, independently of Publish's platform switch.
- Resolve it through the existing declaration bindings and stamp inputs, model style, hand ray and resolved LEFT/RIGHT controller mappings into the publisher's actual page, including required realistic-model assets.
- Add one existing-style Build help line explaining that changing these settings requires re-publishing; rebuilding the launcher alone does not apply them.
- Keep the published-only immersive launcher, two-state publication guard and existing Run UI/store behavior unchanged; add no source-freshness detection.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: Headset publication consumes the selected Build Run choice and app mappings; publication, not launcher rebuilding, updates device input settings.

## Impact

Primarily `packages/control-panel/ui/pages/app.js` and `src/panel.ts`, using the existing Run declaration/preset model, platform-settings projection and page-staging helpers. Targeted HTTP, publisher-page and browser regression coverage plus README/controller documentation change. No new dependency, runtime protocol, launcher or plugin API is planned. Desktop/Browser/Station behavior and recorder are out of scope.
