## Context

Follow-ups recorded in the Automation notes of #233, #235 and #234 and in their archived changes under
`openspec/changes/archive/2026-12-1{6,7}-run-preset-*`. All touch code that landed in those PRs; none changes stored formats.

## Decisions

### Store (#233)

- **Visible names.** `nameOf` keeps its 1–40 trimmed characters and control-character ban, and also requires one character that is not
  whitespace, a format character (`\p{Cf}`, e.g. U+200B, U+200D, U+FEFF) or a combining mark (`\p{M}`). The Save dialog's local
  check uses the same rule so a zero-width name is refused before it is sent. Existing stored names are read as before (a stored
  name that fails the new rule still loads and can be renamed or deleted; only new add/rename input is checked). *Alternative:* fail
  the whole library on such a stored name — refused, it would turn a cosmetic rule into an unreadable library.
- **Checked action.** `checkEdit` returns `{ action, ...fields }`; `mutatePortableRunLibrary` passes `checked.action` to
  `applyEdit`, never `edit.action` again.
- **Replaced app folder.** The refusals "These portable Run settings belong to another app that used this name" and the companion
  variant gain the document's workspace-relative path (`config/projects/<hash>/<file>`) and `{ reason: 'app-replaced' }`. A new
  store function `resetReplacedPortableRunApp(workspace, app, companions)` removes, each under its own lock and only while it is still
  the revision that was read, exactly the documents of this app's address whose owner fingerprint is another folder's: the working
  copy and the companions (`active-run-slot.json`, `run-local.json`). An absent document reads as a new app's (empty values, the
  seeded Run platform, overlay Off), and the next write is owned by this folder. Documents this folder owns, unreadable ones and the
  library are never touched; nothing to reset answers 409. `retirePortableFile` gains an optional expected revision for this. Route: `POST /api/projects/<id>/portable-run/reset` with
  `{ confirm: 'replaced-app' }`, refused while the app runs. Settings shows the refusal with a **Reset Run settings** button that
  calls it and reads again. *Alternative:* message only, manual file deletion — refused, the panel would have no way out of its own
  refusal.

### Server (#235)

- **Debug library refresh.** After `debugTools.handle` answers a non-GET `/api/debug/presets*` request with 2xx, `server.ts` sends
  `run-settings-changed` with no project, which the Apps page already turns into `runSettings.reloadAll()` and the console into a
  Debug reload. The receipt still binds the Debug library revision; only the page learns it changed.
- **Publish destination first.** `publish()` checks `publisherUnconfigured(this.publicationTarget(p).publisher)` before
  `admitDelivery`; `preparePublish` keeps its check for a destination that changes while waiting.
- **Console Debug chooser (skipped).** #234 removed the chooser; Settings shows Debug only for a Desktop Run platform, so
  `setLayouts` writes Desktop values only. Nothing left to change.

### Debug overlay Off (#234 FOLLOW-UP 2)

In `RunSettingsApi.edit`, when the saved overlay is On, the Desktop view had no shown layout, the request's working (and, for `apply`,
library) revision is the one just read and the requested values (for `write` the request's values, for `apply` the preset's) name at
least one layout, Off is saved **before** the working copy write. A stale request is refused without that write, as the existing
"Preset changed or deleted before Apply" scenario requires.
If that working write is then refused, the overlay stays Off with the old empty selection, which is the state the spec already
requires for it. The emptying direction (n→0) keeps Off after the write but retries it up to twice on a 409 stale local revision,
reading the local revision again each time; a different failure is reported as today.

### Settings page (#234)

- **Run presets while running.** `mountRunPresets` passes `locked` to `mountPresetMenu` as `disabled()`: the button is disabled with
  the tooltip "Stop the app to change its Run presets", refreshed on run state changes. Matches task 3.2 and the existing scenario
  "Run session present".
- **Hand timeline blocker.** `activity.debug.configure` gets `blocker: p => runBlocker(p)`; the console disables **Run with hand
  timeline** with that reason as its tooltip, and the click handler refuses when one is set.
- **Post-Save Apply.** `run-settings-state` counts queued value edits (`edit`, `clear`, `apply`, `monitor`) separately from other
  writes (overlay, slot, library). The post-Save Apply checks `editing(projectId)`, not `saving`, so the Save's own library write or an
  overlay toggle no longer cancels it. A new test makes another client write the working copy between Save and Apply and asserts the
  fenced Apply's 409 is ignored and the other client's values stay.
- **Dead model.** `runSummary` and `runSummaryDisplays` (and their `.d.ts` lines and test cases) are removed.

## Skipped items

- #235 device acceptance (3D display, tracker, headset, second screen) and the older host showing the app on the primary screen for up
  to 10 s: need hardware.
- #233's "recheck" notes and #235's "recheck" notes: acceptance work already worked through in those PRs.
- #235 console Debug chooser: resolved by #234 (above).

## Risks

- The reset removes the documents of another folder; the Run platform falls back to the app's seed and the overlay to Off, which
  is what a new app has.
- Overlay Off before a 0→n write is a write that can land while the selection write fails; the result is Off with no layouts, already
  the required state.
