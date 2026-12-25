## Context

Headset Run presets already hold the first Settings block's Display, General and plugin values, applied per app
through its working copy. Controller bindings lived in a separate workspace schema store, chosen per app through
`controllerMapping`, with their own preset menu inside Application > Controllers. Delivery read the app's schema,
never the Run settings.

## Goals / Non-Goals

**Goals:**

- One preset menu for the whole Headset settings block, controllers included.
- Saved controller schemas stay available as Headset Run presets.
- Apps without saved bindings keep publishing the mapping they publish today.

**Non-Goals:**

- Removing the controller schema store or its REST routes; a later change can do that.
- Changing Browser preview mapping, which still uses the app's own mapping.
- Changing the runtime's baked mapping format.

## Decisions

- **Bindings are a Headset Run value, whole.** `controllers` holds both hands in the schema's exact shape and is
  checked by the same `schemaBindingsErrors`. Keeping it whole means preset match, Custom and Reset already work
  through the existing whole-value comparison. Partial overrides of a schema were rejected: they would need a base
  schema reference that the preset could not carry portably.
- **Absent means the app's own mapping.** A working copy without `controllers` draws and publishes the schema
  `controllerMapping` names, or Default. This keeps existing apps and presets unchanged with no migration of
  working copies.
- **The first binding edit starts from what is shown.** An edit with no saved bindings starts from the app's own
  mapping, so the other inputs keep their shown bindings.
- **Delivery names the source.** A stamped Run mapping takes the applied preset's id and name, or `custom` and
  Custom, so delivery logs and the runtime's schema identity say where the bindings came from.
- **Copy once, on panel start.** A record file `config/run/controller-presets-copied.json` marks the copy done, so
  deleting a copied preset does not bring it back. Built-in schemas are copied too, so the one menu offers every
  choice the schema menu offered. An app's own Custom schema is not copied: it belongs to that app.
  A schema whose bindings already match a Headset preset is skipped, names get a number when taken, and the copy
  stops at the 64-preset limit. A workspace without a schema store copies nothing and writes no record.
