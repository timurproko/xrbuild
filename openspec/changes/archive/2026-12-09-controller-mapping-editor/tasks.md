## 1. The runtime applies a baked controller mapping at start, with built-in schemas and shared validation

- [x] 1.1 Use PR 163's merged names everywhere (`recenter-panel`, `move-panel`, `APP_ACTION_ID`, `onControllerAction`); add no runtime action; keep the `controller-input` MODIFIED delta in step with the Default schema (design D2, D10).
- [x] 1.2 Add `packages/runtime/src/controller-schemas.ts`: `BUILT_IN_SCHEMAS` (Default, Left-handed mirror, Trigger only), editor slots and kinds, `CORE_EDITOR_CHOICES` with labels, `schemaBindingsErrors`, `appActionsErrors`, `toControllerMapping`, `schemaRevision`; export them from `@app/runtime`.
- [x] 1.3 Make `DEFAULT_CONTROLLER_MAPPING` equal `toControllerMapping(BUILT_IN_SCHEMAS.default)`.
- [x] 1.4 Read `__APP_CONTROLLER_MAPPING__` and `__APP_CONTROLLER_SCHEMA__` in `index.ts` at start: apply a valid mapping, warn once and keep the default for an invalid one, expose `runtime.controllerSchema`.
- [x] 1.5 Tests in `packages/runtime/test`: built-ins round-trip through `parseControllerMapping`; mirror swaps hands and face buttons; slot and app-action validation errors name their path; a right `menu` binding is refused by `schemaBindingsErrors`; each editor choice writes the inputs in D1; a baked mapping is applied at start; an invalid one is ignored with one warning; `setControllerMapping` after start still wins.

## 2. The workspace stores mapping schemas with read-only built-ins

- [x] 2.1 Add `packages/control-panel/src/controller-mappings-state.ts` on the `run-presets-state.ts` pattern: `config/controllers/mappings.json`, revision, lock, atomic write, 64 schemas, 128 KB, duplicate, rename, bindings, reorder, delete; built-in ids refused with 409.
- [x] 2.2 Add the `/api/controllers/mappings` routes in `panel.ts` (design D4) with `slots`, `choices`, `builtIns`, `usedBy`, and the `controller-mappings-changed` hub event.
- [x] 2.3 Tests `packages/control-panel/test/controller-mappings-state.test.ts`: missing file; duplicate of a built-in and of a copy with unique names; rename clash; bindings with an input the hand lacks refused; stale revision 409; built-in edits 409; invalid file 409 without rewrite; lock and temp file cleaned up; `usedBy` counts.

## 3. App manifests choose a schema and declare their own actions

- [x] 3.1 Add `controllerMapping` and `controllerActions` to `Manifest` and `validateManifest` in `projects.ts`, using `appActionsErrors`.
- [x] 3.2 Keep a bundled app's `controllerMapping` as a personal run setting in `project-run-settings.ts` and list it as personal in `embedded-source-refresh.ts`.
- [x] 3.3 Tests in `app-manifest.test.ts` and the run-settings tests: valid and invalid ids; duplicate, reserved, overlong and wrong-kind actions with field paths; a bundled app's choice saved in run settings, not the product manifest.

## 4. Every WebXR output carries the app's resolved controller mapping

- [x] 4.1 Add `resolveAppControllerMapping` (missing schema to Default, notices for undeclared or wrong-kind app actions, revision) and `controller-mapping-document.ts` with the escaped, idempotent head block.
- [x] 4.2 Stamp it for `webxr` apps in `package-staging.ts` (through `packageRunInputs`), `source-staging.ts`, `publicationApp` and the preview document route in `server.ts`; write the summary and notices to the job log.
- [x] 4.3 Tests: stamping is idempotent and escapes `</script>` and U+2028 in a name; a Headset package, a publication and a preview carry the mapping; a host app does not; a deleted schema builds with Default and logs the notice.

## 5. A shared controller map component draws both controllers with colour-coded callouts

- [x] 5.1 Add `packages/control-panel/ui/shared/controller-art.js`: own line art of the left and right controller, front and side views, `data-input` per slot, anchors in SVG units, `currentColor` strokes, no vendor marks (start from the mock in this change).
- [x] 5.2 Add the `xrb-controller-map` component (`design-system.css` tokens referencing existing ones, callout rows, leader-line overlay, stacked and line-free narrow layouts) and, if missing, the shared dropdown's option-group row.
- [x] 5.3 Register a "Controller map" gallery case in `design-system/gallery.js` and list the component in `DESIGN-SYSTEM.md`.
- [x] 5.4 Tests: `design-gallery-browser.test.ts` case renders in light and dark; each slot has one element and one anchor; lines end on anchors at three widths; no lines below 480 px.

## 6. Headset apps' Settings card edits the schema on the drawn controllers

- [x] 6.1 Add `ui/features/hands/controller-mapping.js` and the Controllers group in `ui/pages/app.js` for `isHeadset(sm) && !!sm.platform`: Schema field, hint with Duplicate, stage with callout menus filtered by kind, reserved system button, locked while running.
- [x] 6.2 Extend `ui/features/shell/preset-menu.js` with `readOnlyIds` and `customValues: false` and mount it for schemas (choose, Duplicate, Rename, Delete with usage in the confirm text, reorder); Hands and Run unchanged.
- [x] 6.3 Save the choice through `settings-writer.js` (bundled: run settings) and edits through `PUT …/bindings` with revision; re-read on 409 and on `controller-mappings-changed`.
- [x] 6.4 Browser tests `controller-mapping-browser.test.ts`: section only for Headset; built-in read-only with Duplicate selecting the copy; a callout edit saves and survives reload; menus list only fitting choices and this app's actions; undeclared action marked; system button not editable; Hands and Run preset menus unchanged.

## 7. Docs describe controller mapping schemas, app actions and the Controllers section

- [x] 7.1 Add `docs/controller-mappings.md` (store format, built-ins, `controllerMapping`, `controllerActions`, baked globals, how app actions arrive) and link it from `README.md`, `packages/runtime/README.md` and `docs/ui-components.md`.
