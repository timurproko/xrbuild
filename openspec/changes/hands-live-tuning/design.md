## Decisions

Use a synthetic `run:<run-id>` editor identity backed solely by memory. Existing adjustment and mesh validators can use its writer without invoking a disk writer. Bound requests retain that identity; obsolete requests fail rather than falling back to an idle preset or another run. Unbound Hands UI reads discover the current run. An old idle write is rejected while a run owns the editor.

Keep drawing controls in an optional `drawing` member of the acknowledged profile envelope, outside the persisted HandProfile. The shared runtime applies visibility and mesh style at the same frame boundary as the profile. Visibility never changes mesh generation, acquisition, filtering or interaction; subsequent geometry updates cannot undo hidden state.

Reuse the mesh run's validated live configure/generation/retirement path for layer choice, enable and plugin-declared settings. No plugin-specific settings or behavior enters core. Mesh configuration can prepare asynchronously and does not claim successful drawing before acknowledgement.

The provider remains fixed for the lifetime of acquisition, as required by the existing ownership contract. The source picker identifies that source and is disabled while controlling a run. Viewport reference scene (grid, monitor, axes and test object) stays local rather than inserting content into an app. Runtime mesh/display preference changes are not written to browser storage. Preset management is unavailable while driving an app.

App preset choices use the same named-only order as the Hands menu. Legacy `default`, absent and deleted references resolve to the first visible named preset without any manifest or personal-setting migration. When no named presets exist, the app selector has a disabled No presets placeholder and operations retain the base-profile fallback. The resolved concrete preset id/name seeds live tuning, so the locked control's accessible name identifies the real launch preset rather than the legacy alias. The control keeps the exact idle icon markup and dimensions without added visible text; only its disabled state, tooltip and accessible metadata change, preserving tab-row layout.

## Verification

Focused runtime-contract tests must exercise the reported named mesh layer through the real envelope decoder/receiver and standard HandVisual, independently toggling mesh and skeleton and retaining visibility across new mesh surfaces. API tests assert unchanged profile, preset and project bytes, wrong-editor-preset targeting, live generic mesh settings and reset on stop/relaunch. UI request-routing tests fence obsolete bound requests. No test-generated hands are presented as hardware acceptance.
