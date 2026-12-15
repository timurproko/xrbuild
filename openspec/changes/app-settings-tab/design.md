# Design

## Context

`projects.ts` validates project manifests without running code; Render's shared runtime module validates its own values and emits launch parameters and a document stamp. `Panel.setRunSettings` already holds per-project, per-run overrides, `componentSettingsScope` authenticates preview and native reads, and `app-rendering-client.ts` has serial bounded polling. The current Render code and live tests use temporary edits, consistent with the newer temporary-run requirement; an older Render requirement describes immediate persistence. This proposal follows the current run behavior without changing or reconciling Render.

## Goals / Non-Goals

- Reuse the managed launch, live update and staging mechanisms without making app parameters part of the Render or library contracts.
- Keep one declarative contract that can be validated on the server and in the neutral runtime, with no executable manifest hooks or app-specific UI logic.
- Do not add a service, new run credential, new host bridge, publisher-specific rule, new release-freshness state or consumer-app change.

## Decisions

1. **Declare settings in the app manifest.** Use optional `appSettings`, an ordered array of entries with `id`, `label`, `type` and `default`. An `enum` has `choices: [{ id, label }]`; a `toggle` has a boolean default; a `number` has `min`, `max`, `step` and a numeric default. Use `appSettingValues` for saved overrides by ID. One pure runtime-owned validator/codec checks declarations, defaults, patches and typed value maps and serializes the payload for both launch and stamping. Keep field errors attributable; reject unknown keys, duplicate or unsafe IDs, out-of-bounds inputs and type coercion. Limit to 16 settings, 16 choices per enum, safe letter-led IDs of at most 32 characters and plain labels of at most 80 characters. Require finite numeric boundaries, positive step and finite step arithmetic; compare step alignment with decimal tolerance. The size cap also bounds the serialized/encoded value map. Validate saved overrides with their declarations; if an author removes or retypes an ID, update any incompatible saved override as part of the manifest edit. An executable runtime-only declaration would require discovery to start or import app code and would not reliably work with locked or packaged apps.

2. **Generate one section using the current Settings card.** Render an `App` group from the checked declaration next to Render where both exist. `mountSettingsTabs` derives the single `app` tab from that group's heading and already handles order, compact/expanded modes, keyboard navigation and a disappearing selection. Use the existing dropdown, toggle and bounded number field; display labels as escaped plain text and send one typed ID/value patch per edit. Keep the card off Publish as today. Respect `p.readOnly` on the UI and both server mutation paths, without materializing a locked app just to change a setting. A bespoke page or per-app tab name would duplicate navigation and fragment the browser's saved order.

3. **Use the existing saved and temporary write paths.** Idle saves use the manifest writer's stale-write and job guards, merge only the changed app value, and omit overrides equal to defaults. Serialize pending edits and only roll back the refused field, not other pending edits. Live saves add an `appSettings` kind to the existing `runtime-settings` route and its run-start identity, hydration and optimistic field-overlay flow. Validate and merge field patches over current run values, recheck run identity before applying, and never retry a live write as an idle save. A read-only App settings response reuses the active preview/native scope check before and after async lookups, with the same loopback/CORS policy and no caching. Use the approved project/run pair, not a client-supplied path. Keep values separate from the Render response and reuse only its transport primitives: extract/reuse the scoped endpoint builder and bounded serial JSON poller with Render behavior kept intact.

4. **Give app code a synchronous read-only store.** With `createRuntime(..., { appSettings: declaration })` (also through `createApp`'s runtime options), `runtime.appSettings.get(id)` returns the resolved scalar, and `runtime.appSettings.onChange(id, listener)` returns an unsubscribe. The app supplies the same declaration it published in the manifest, for example through a bundled import of that field; do not make a browser fetch its project manifest. Validate incoming maps against the declaration, ignore invalid transport snapshots, and resolve managed launch values before stamped values before defaults. No declaration means no poll. Dispose with the runtime; stop the poll on a retired scope. This leaves applying a value to the app (lighting, sound or something else) entirely with its code.

5. **Freeze delivery in the existing page pipeline.** Carry a bounded encoded `app-settings` value map with managed preview and native launches, for both built and dev paths. Add the independently validated effective saved map to the existing staging inputs for embedded packages and publications. Apply one idempotent neutral `__APP_SETTINGS__` stamp before staged-file verification, with script-safe JSON. Do not copy tokens or declaration labels into that stamp or modify the source/shared entry. A package that opens a published URL gets no local settings query override: the release document is the authority across Desktop Embed off and Headset. Add an existing-style re-publish hint only where such an app has App settings, integrating with the existing Headset hint rather than adding a second status surface.

## Risks / Trade-offs

- **Late, rapid or rejected edits** → Merge per field, preserve newer optimistic tickets, and bind temporary edits to the same run across reload and Stop.
- **App code and manifest change independently** → Validate at both ends; a runtime with a mismatched declaration will not apply incompatible data. Authoring guidance uses the same declaration for both.
- **Launch size and HTML injection** → Bound identifiers, counts and serialized bytes; stamp only checked scalars and escape script-sensitive characters. Older runtimes simply ignore the new parameter and stamp.
- **Versioned publication** → No live propagation to old releases or publication freshness check. Existing releases without a stamp use app defaults; re-publish to change them.

## Migration Plan

The fields and runtime option are opt-in. No existing manifests or delivered files are rewritten. An app opts in with an updated runtime, a declaration and code subscribing to the settings it uses. An author can remove the opt-in and its saved overrides; the App section then disappears on discovery.
