# Design

## Context

See `proposal.md` for motivation. `controllerSettingsHtml` currently renders a Schema dropdown, inline presets slot, built-in hint and Duplicate button. `mountControllerSettings` owns the shared preset menu inside that content. `app.js` renders the Settings card header separately and saves schema selection through a hidden `controllerMapping` input's change event. The existing browser test explicitly targets the controls being removed.

The shared `preset-menu.js` already provides selection, protected built-ins, context-menu Duplicate and user-schema rename/delete/reordering. No additional menu component or server contract is needed.

## Goals / Non-Goals

**Goals:** One shared preset entry point, stable app-choice saving, reliable menu lifecycle across Settings redraws, and regression coverage for header placement and context-only duplication.

**Non-Goals:** Changing schemas, bindings, persistence APIs, runtime behavior, app packaging, Hands or recorder features. Do not remove missing-schema or store-error diagnostics along with the unwanted built-in hint.

## Decisions

1. Render the preset slot in the Settings owner header immediately before the existing collapse button, only when controller settings exist. Pass or resolve that owning slot when mounting controller settings, rather than searching only inside the content. Reuse shared icon/button and floating-menu styling. Keeping an inline duplicate selector was rejected because it retains the clutter the person identified.
2. Retain the hidden form input and existing app-choice save path without a visible Schema field. Built-in bindings stay disabled and editable copies continue to save immediately. Retaining the save path avoids changing manifest semantics or bundled personal settings.
3. Reuse the shared preset context menu for Duplicate, Rename, Delete and ordering. Remove the separate content Duplicate path and the built-in instructional hint. Preserve usage/fallback/error messages where applicable. A new menu implementation or Hands-specific imports are unnecessary.
4. Tie header menu disposal and remounting to the current Settings card/controller editor lifecycle. Lock the header trigger during a running session and keep preset clicks independent of card collapse. Redraws caused by remote schema changes must update both the map and header menu without leaving stale listeners.
5. Update the existing real-browser controller test to drive schema selection and duplication through the header menu, assert that the removed controls/text are absent, exercise collapse isolation and retain persistence, app actions, read-only and concurrent-save coverage. Add focused document/state checks only as needed and update the owner documentation.

6. Seed the shared menu's existing refresh API synchronously from the loaded controller store immediately after mounting. The normal background read may still check for external edits, but the first click already has rows. This needs no shared preset component change or additional request on the critical click path.

7. Render one existing controller-map instance per hand inside two sibling Settings groups. Let the existing Settings tabs discover their headings, maintain order and hide/show each section. Keep one header preset menu and one hidden app-choice field; redraw both existing section elements together so their tab ids, bindings and leader lines stay valid. The shared map defaults remain unchanged for the design gallery.

8. Await the cached schema read alongside the initial project request, and preload the controller-map and preset-menu modules in the same read. Settings can then render the maps and mount its seeded preset icon synchronously; choosing another project reuses the cache. Cold startup stays in the shared page-loading lifecycle, and a failed read renders a controller-specific error without blocking the project list.

9. Order shared-map callouts by the existing input colour groups, with drawing height as a tie-breaker within each group. Slot identifiers and drawing anchors are unchanged, so the existing measured leader-line renderer follows the reordered rows without rewiring inputs.

## Risks / Trade-offs

- Header slot outlives a content redraw or a project switch → dispose the old menu explicitly and mount against the current card; cover repeated selection and navigation.
- Removing the dropdown breaks app-choice saving → preserve its hidden input/change contract and assert saved manifests and reload behavior.
- Header clicks accidentally collapse the card → use the existing independent icon-button pattern and assert the collapse state is unchanged.
- Removing help text hides actionable failures → remove only the built-in instructional hint, preserving missing-schema and store-error diagnostics.
- Browser baseline timing is variable → record exact failures and focused reruns; never weaken assertions to make a run green.

## Migration Plan

No stored-data migration is required. Refresh the browser to load UI changes; use Restart for any server changes. Rolling back restores the previous controls while reading the same saved schemas. The dev panel stays on port 5193 and no device is started for this change.
