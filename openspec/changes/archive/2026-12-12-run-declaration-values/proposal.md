# Proposal

## Why

The checked-owner model already owns Run fields and preset lifecycle decisions, but the page still duplicates snapshots, application, preference keys and defaults. Move that next slice behind the same model without changing any behavior or wording verified on main.

## What Changes

- Pin main's literal values, applied manifests/preferences, key aliases, reset/default results and failure timing before replacing any page consumer; push that baseline first with the old page passing.
- Bind page snapshots, preset application, selected/Custom state, preference identities and defaults to the platform's checked registry entry for Desktop, Browser and Headset, using pure model results and IO-only adapters.
- Extend actual page-wiring regressions for owner/list separation, surface facts, apply/reset/Custom and queued-save rollback; document the migrated consumer.
- Leave summary chips and obsolete chip arrays for the next PR. No declaration-only extensibility test, packaging/publication policy, recorder, transport/storage format or UI/wording change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: require page snapshots, application, selected-preset keys, preference handling and defaults to consume the checked-owner Run model while preserving per-consumer behavior.

## Impact

Primary seams are `packages/control-panel/ui/pages/app.js`, `ui/shared/models/run-page-model.js`, `ui/shared/models/run-preset-model.js` and their adjacent types; focused baseline/model/adapter/page tests and `docs/development.md` describe the result. Existing SettingsWriter/platform effects, storage routes/revisions, package/Export consumers and CI lanes remain compatible. One outcome, one PR; implementation waits for plan approval.
