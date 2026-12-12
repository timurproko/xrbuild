# Design: extract the per-kind capture coordinator

## Start here

This PR delivers **only the behavior-preserving coordinator extraction**. Read `docs/recorded-input-contract.md`, `packages/plugin-api/recorded-input.ts`, `docs/desktop-delivered-input.md` and the archived `input-recorder-desktop-controls` change for the follow-up constraints, not as permission to implement mouse here.

Read these functions first:
- `hands-capture.mjs`: `createHandsCapture`, `unavailable`, `updateTarget`, `offset`, `elapsed`, `event`, `arm`, `pump`, `tick`, `start`, `finish`, `close`.
- `capture-writer.mjs`: `createCaptureWriter`, `enqueue`, `checkpoint`, `sealPartial`, `finish`; `capture-recovery.mjs`: `prefix`, `recoverCapture`; `capture-publish.mjs`: `assembleAndPublish`; `input-format.mjs`: `validateTrack`, `validateEvent`; `input-reader.mjs`: `openRecording`, `events`, `checkpoint`.
- Owner tests: `test/hands-capture.test.mjs`, `test/capture-writer.test.mjs`, `test/capture-recovery.test.mjs`, `test/capture-browser.test.mjs`; `server.mjs`: `createPanelExtension`.

## Context and boundary

The existing hands service combines hand descriptors/raw-publication decoding with generic take lifecycle. Extract rather than fork it. Mouse, keyboard/text dropping, mixed readiness, replay round trip and UI track presence are deferred below. Existing digital eligibility refusals remain exact; no source or device starts on discovery.

## Decisions

- `input-capture.mjs` owns discovery subscriptions, the single take/activity reservation, active intervals, Max/uncertainty deadlines, writer/ordinals/checkpoints, bounded pump/drain, save races and cleanup.
- A registered kind adapter supplies capability compatibility/guidance, source identity/eligibility, track descriptors, observation and normalized source records/timing. The coordinator contains no hand payload construction or raw-hand capability access. A later adapter is one registration, not a second lifecycle.
- `hands-capture.mjs` retains `createHandsCapture` as the existing server/test entry and registers the hands adapter with that coordinator. Do not change server/UI APIs, clock math, descriptor fields, exact refusal text, initial state, limits, timeout behavior or incomplete-prefix reasons.
- Literal baseline cases land and run against the original implementation first. Keep every existing assertion; do not generate expected results from the new adapter or coordinator.

## Single outcome and focused checks

Done when Hands goes through the shared coordinator and all literal baseline/existing capture regressions pass unchanged, including exact payload/provenance, Pause/Resume/uncertainty/frontier equality, quiet Max, source faults, one-save races and verified cleanup. Document the adapter contract in the recorder README.

Targeted commands:
- `node --test embedded/plugins/hand-recorder/test/hands-capture.test.mjs embedded/plugins/hand-recorder/test/capture-writer.test.mjs embedded/plugins/hand-recorder/test/capture-recovery.test.mjs`.
- `node --test embedded/plugins/hand-recorder/test/capture-browser.test.mjs` with explicit `XRB_CORE`, `XRB_PLUGIN_API`, existing `XRB_TEST_BROWSER`, and short task-owned `XRB_TEST_ROOT`; check the fixture did not skip and stop its ephemeral server. Never touch ports 5192–5195.
- CI-critical: `corepack pnpm check:types`; `corepack pnpm check:names`; `corepack pnpm --dir tools/module-boundaries test`; `node --test packages/control-panel/test/prerequisite-producer.test.ts` (no blind producer/resource pin refresh).
- Public build: `node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts`.
- Embedded boundaries: `node --test --test-concurrency=1 packages/control-panel/test/native-build.fixture.ts packages/control-panel/test/embedded-workflows.fixture.ts`.
- Use a short task-owned test root (a temporary unused-drive alias if necessary), not product storage. No full root/embedded suite. No native edits are planned; if needed unexpectedly, stop for scope approval and freshly build every target compiling changed sources, then run relevant native fixtures and deliberately review prerequisite-producer/resource pins.

## Risks / migration

Adapter indirection must not alter admission/frontier/cleanup semantics: baseline first, small extraction, existing tests retained. Preserve files, settings, plugin identity and all published capabilities; rollback is the prior single module. This refactor is not new capture/replay acceptance.

## What remains — follow-up pull request, not this PR

The original second outcome is retained verbatim:

2. **Capture-ready Desktop mouse takes, including mixed storage and existing-row presence.** Done when synthetic source-to-writer tests prove both-edge uncertainty/frontier exclusions, 60-second Pause, idle Max, cancel/capture loss, dropped keyboard/text, initial/checkpoint state, deterministic cross-kind order, bounds, retirement, crash recovery and one save/reservation; a captured mouse track passes the sole reader and existing `playbackNormalizer`/scheduler preflight. Mouse projection onto a mouse-only fixture target demonstrates replay admission without claiming mixed-kind replay. Browser fixtures prove the same flat UI, selection, kind summary and Hands-only isolation.
   - Add `test/mouse-capture.test.mjs`; run it with `test/hands-capture.test.mjs`, `test/input-format.test.mjs`, `test/input-reader.test.mjs`, `test/mouse-playback.test.mjs`, `test/capture-recovery.test.mjs`, `test/library.test.mjs`.
   - `node --test packages/control-panel/test/delivered-app-input.test.ts packages/control-panel/test/capture-targets.test.ts packages/control-panel/test/delivered-input-launch.test.ts packages/plugin-api/test/delivered-input.test.ts`
   - Browser: `node --test embedded/plugins/hand-recorder/test/capture-browser.test.mjs embedded/plugins/hand-recorder/test/browser.test.mjs`, with explicit `XRB_CORE`, `XRB_PLUGIN_API`, existing `XRB_TEST_BROWSER`, and short task-owned `XRB_TEST_ROOT`. Assert no environment-driven skips. Fixtures use ephemeral ports, never 5192–5195, and stop all servers/children.

Follow-up design constraints: join delivered source to actual target/run/document/surface epochs; allow separately provided hands without pretending the digital source supplies them; require captureReady. Share one clock using original dispatch mappings and applied intent/applied/refused sequence fences, never backfill uncertainty or count it toward Max. Use the existing v3 writer/sole reader and honest initial/periodic mouse-state checkpoints, transport-compatible bounds and incomplete verified prefixes. Explicitly drop deferred keyboard/text at the adapter seam, not persistence. Capture and playback remain mutually exclusive. Display Mouse/Hands through the existing row detail and optional validated publication metadata, not new components or track controls. Preserve the native observer's documented limits. No managed-hand or mixed-kind playback is implied.
