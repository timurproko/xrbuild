## Why

Headset presets are now one Run preset system, and no panel page writes controller schemas any more. The schema write
routes (duplicate, Custom, save, reset, order, bindings, rename and delete) and the schema usage counting remain in the
panel without a caller. They are a second write path to the store that nothing uses, and the usage count serves only a
page that no longer exists.

## What Changes

- The panel serves `GET /api/controllers/mappings` only. Its answer no longer carries `usedBy`.
- The write routes and their store helpers are removed; a request to them is not served. The store file is read as
  written and never rewritten by the panel.
- The `controller-mappings-changed` event, which only the write routes sent, is removed with its page listener.
- `docs/controller-mappings.md` describes the store as read-only, and says how a stored schema is changed.

People using the panel see no change in what it shows or saves. Reading a store, copying it into Headset Run presets once,
and building or previewing a Headset app behave as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `controller-mappings`: the workspace store is read-only in the panel.
