## Context

- `packages/control-panel/ui/app.js:2032–2082` derives the pill from the `hands/postprocessing` response, so a preset with no enabled mesh returns Ready before any live evidence is considered. `packages/control-panel/ui/app.js:3673` places the pill beside the preset dropdown.
- The supplied Hands screenshot shows a managed run. The Hands page mounts shared navigation at `packages/control-panel/ui/hands.js:168`; `packages/control-panel/ui/navigation.js:204` mounts the managed header. `packages/control-panel/ui/app-run-header.js:10–19,47–52` reads `/api/run/state` and presents app lifecycle, not tracker health. When Hands owns acquisition instead, `packages/control-panel/ui/hands-live-controls.js:54–61,76` presents the standalone session lifecycle.
- The managed run already has provider evidence: `packages/control-panel/src/panel.ts:623–626` relays the host’s live `handState`, and `packages/control-panel/ui/app.js:4457–4472` uses it for the header’s tracking meter. That is the provider signal to share; an app-level Running label is not evidence that the tracker started.

## Goals / Non-Goals

Use one authoritative provider signal for the app’s status views, including the Hands preset pill, without changing the app header’s lifecycle or Stop/Pause behavior. Do not start a second acquisition session, alter mesh delivery or package gating, or infer tracking from detected hands, rates, version labels, or the renderer reaching Running.

## Decisions

- Bind live provider evidence to the current run, project, and resolved launch preset. Use the existing run/status channel for both initial reads and live changes; if its initial snapshot lacks provider state, expose the same run-bound evidence there. Clear it on stop/replacement and reject stale updates. The managed Hands view uses that same snapshot when presenting provider state; its header continues to describe the app lifecycle. Standalone session status must not mark an unrelated app’s preset live.
- Keep mesh/prerequisite diagnostics and packageability separate from positive tracking evidence. Preserve current warning/error and startup labels and hints. Running requires provider confirmation for the matching preset; mesh delivery, app lifecycle, and version chips alone cannot turn it green. Use a single status mapping for initial rendering and in-place updates so a late mesh refresh does not restore stale text or rebuild the dropdown.
- Reuse `state ok` and `state neutral`; both the version chip and run header use the `--ok` token for success. Add a Ready/Running preset specimen to the existing Statuses and feedback section in `packages/control-panel/ui/design-system/components.html:74–76`, not a new theme or a separate workflow page.

## Risks / Trade-offs

- An app may be running even when its tracker is not. Keep the two signals distinct so the preset pill never promises tracking based on app lifecycle alone.
- Delayed status from a previous run can look valid for a shared preset. Exercise stop, run replacement and another project using the same preset in focused tests.
- Public PR evidence must not expose private apps or provider names. Capture the same in-run state on the original and updated UI using a disposable neutral fixture, store both images in ignored `.artifacts/`, and attach them to the PR after review for private details.
