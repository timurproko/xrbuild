# Design

## Start here

**One outcome:** a writer-created v3 clip containing mouse and hands replaces both inputs of the same running managed app under one transport; single-kind and standalone Hands retain their existing defaults.

**First tasks, before mixed implementation:** shorten actual tool working paths in `packages/control-panel/test/native-build.fixture.ts` and `embedded-workflows.fixture.ts` (short fixture prefixes/child names, not merely an alias that canonicalization expands); retain canonical containment and product-write assertions. In `packages/runtime/test/runtime-recorded-hands-pointer.test.ts` the shared contact fixture must use genuinely open fingers or authoritative false gesture flags, and assert processed `pinching`/`grabbing` are false; coincident joints with native gestures disabled are not neutral evidence.

**Entry points:**
- Recorder: `playbackNormalizer` in `playback-normalize.mjs`; `RecordingPlayback.peek/start/historyCheckpoint/reconstruct/reset/deliver/observe/stopOwned` in `playback.mjs`; `openRecording`'s `merged` cursor in `input-reader.mjs`; `createPanelExtension`'s `currentTarget` in `server.mjs`.
- Contract/broker: runtime `recorded-input.ts` adopt/send/control/consumer/state types; plugin API `recorded-input.ts` re-exports; panel `RecordedInputBroker.frontiers/transaction/adopt/send/consume/control/release` and native binding `recorded-input-native.ts`.
- Consumer/native: runtime `ManagedRecordedInputConsumer.apply/cleanup`, `connectNativeRecordedInput`, `createNativeHandsAdapter`, `createNativeMouseAdapter`; native `recorded_input_bridge.cpp` kind-set request/receipt aggregation and `recorded_lane.h` `Lane::finish`. Preserve the existing kind policies and sole terminal operation.
- Evidence: recorder playback/reader tests, panel broker/managed/native tests, `runtime-recorded-hands-pointer.test.ts`, `recorded_lane_tests.cpp`, `recorded-input-cef.fixture.ts`; reviewed `prerequisite-producer.ts` pin; `docs/recorded-input.md` and `recorded-input-contract.md`.

**Done:** actual CEF receives both writer-created tracks in one total order with applied ACKs; Pause, paused seek, In/Out range, Stop, Out and duration boundaries apply to the entire set; per-kind cleanup is independent, bounded and truthfully reported. No stuck runtime-owned press/pinch/grab after applied cleanup; unverified cleanup never claims app rollback. All native targets are built fresh, and focused type/name/module/public-build/embedded/producer gates are exercised without devices or reserved ports.

## Context

See proposal.md. Main already contains per-kind native ownership, one terminal function and fail-open cleanup, plus both real adapters. The remaining explicit blockers are `playbackNormalizer`'s mixed-set refusal, `normalizer.kind`-based reconstruction, and `RecordedInputBroker.frontiers` deriving metadata only for one kind. `ManagedRecordedInputConsumer` gates sets atomically but sequentially awaits controls/releases; a hung kind can starve the next cleanup. The reader already merges bounded timing/disk-span heads for up to 16 tracks; it does not permit concurrent iterators. Recorder target resolution currently filters only standalone Hands.

Binding inputs are the owner's mouse/hands-only decisions, the archived shared-lane and managed-hands designs, and contract C2–C9/H1–H5. Keyboard remains deferred. Max duration remains the capture owner's active-time setting; playback honors the finalized file's duration/integrity, not a second recording implementation or wall-time cap.

## Goals / Non-Goals

**Goals:** registered-kind orchestration; one clock/global credit; per-kind sampling safety; atomic user-visible controls with honest aggregate failure; independently progressing cleanup. Pure logic gets fast tests before expensive CEF coverage.

**Non-Goals:** new UI/chooser, recording or on-disk schema changes, keyboard, a second reader/index/clock, another hand processing/contact oracle, app-state rewind, OS injection, tracker/device startup or ports 5192–5195. A failed admitted kind is never silently removed so the rest can pretend to play a complete clip.

## Decisions

### Registered policies and timing-only frontiers

Replace scheduler-wide `normalizer.kind` decisions with a registry keyed by kind/schema. Each registered policy owns descriptor/event normalization, representable-track limit and reconstruction checkpoint/window/count budget. Existing mouse and hands implementations retain their current semantics; a test-only future policy proves the scheduler has no two-kind switch. Unsupported kinds remain reported; supported disabled/unavailable/unrepresentable tracks still refuse the complete set before gates.

Expose bounded timing-only frontier snapshots from the sole reader's existing merge cursor; retain one active iterator and its existing disk-span heads, not per-kind payload queues or a second index. Carry first/next per-kind offsets through additive normalized adopt/send/reset metadata to the broker and negotiated consumer `nextInputOffsets`. The broker validates keys against admitted registered kinds, finite half-open offsets, monotonic successor transitions and consistency with the admitted global minimum; duplicate fingerprints include metadata. Reset replaces all old frontiers; silent history cannot advance a visible sampling frontier. Single-kind omitted metadata keeps the present derived behavior; older consumers retain their request shape. Update the shared contract revision deliberately, retaining capability version 1. Mixed support additionally requires `kindResults: 1`: preserve the three-field initial bind, request `kindResultProtocol: 1` through old-compatible ready, and confirm separately before advertising independent receipts. Either older peer retains single-kind playback without accidentally advertising mixed support.

A global successor alone is insufficient: several mouse events may precede the next hands observation. Independent per-kind credits/clocks would instead destroy total order. Use the existing global clock and ACK; sampling clamps to the earliest pending event of any admitted kind as well as Out. After another kind actually applies input, `ManagedRecordedInputConsumer.apply` invokes the sampled adapter's synchronous `advanceClock` boundary without sending it that kind's payload. Empty/exhausted kinds have no known next offset and preserve ordinary gap aging; missing promised data freezes the shared clock, never skips it.

### One reconstruction/transport transaction

Before reset, query each admitted track's registered history plan using the same reader: mouse's checkpoint strictly before P plus all required transitions (65,536-record/five-wall-second bound); hands' causal `[max(0,P-1000),P)` prefix (2,000 observations/five wall seconds). Iterate the union from the earliest plan start, admit only each plan's own history interval, preserve total order, and count budgets separately. No mouse history may leak into hand warm-up or vice versa. Settle the iterator before checkpoint lookup, replacement or close.

Play/adopt gates the full set before any reset awaits. Controls revoke/freeze the shared data generation, start the selected kind operations at the same serialized boundary, and publish success only after every required applied ACK. Pause keeps hands' continuous frozen hold while cancelling mouse digital state; Resume uses existing re-arm rules. Seek/range reconstruct silently and preserve target Pause. Range means the existing In/Out interval only. Stop, Out and verified duration end retire both kinds independently of rendering, retain position and leave the app running.

Extend `server.mjs`'s passive resolver to the unique authorized running managed target or existing standalone Hands target using core descriptors only. Ambiguity refuses without selecting by file data, cached URL, panel DOM or a new chooser. Revalidate exact epochs on Play; active leases never transfer to a replacement target. Keep the existing transport/browser contribution unchanged.

### Independent native terminal state, aggregate transport failure

Start bounded per-kind control/cleanup work without serially waiting for another kind's receipt. Keep each kind's original token/address/deadline and `Lane::finish`; do not reset the other kind's slots, extend deadlines on interruption, or create a recovery state machine. Return per-kind terminal/resync facts through bounded additive ACK/state metadata. The broker fails the shared playback honestly on an admitted-kind failure and initiates cleanup of the remaining kind immediately; it does not consume further clip events or silently degrade to a subset. That is transport failure, not corruption/stalling of the surviving kind's cleanup or live input.

Verified release retains each existing neutral/fresh-capture barrier. Unverified ending returns that kind's live input unconditionally by its original five-wall-second deadline, independent of aggregate replay-admission quarantine or a surviving caller. Fresh live input of a completed kind must work while the other is still cleaning up. Late replies cannot revoke new live state, reacquire replay or affect another kind. Applied runtime cancellation clears owned buttons, pinch/grab/drag without click; missing proof remains `cleanup-unverified`, never a promise to undo arbitrary app state.

### Extend the existing table, not a collection of exceptions

Parameterize the existing pure/native and real-CEF cleanup tables over ending kind × named ending (takeover, Pause, seek, range, Stop, Out, focus cleanup) × interruption (none, live input, focus loss, hash, navigation, lane loss, caller abort) × receipt timing (on-time/late/absent) × failing kind (neither, first, second, both). Keep both lanes active so each row asserts the unaffected lane's slots, ownership, subsequent ACKs and live return as well as the ending lane's original deadline. Natural document/lane retirement may affect both, but one kind's timeout must not be used as evidence for another's cleanup.

Every row first proves the named operation started in the actual sink and then asserts its exact expected result/rejection; no blanket catches, resolved placeholder promises or substituting lane loss for Stop/Out. Bind mixed writer/reader/backend traces through actual CEF mouse dispatch and the actual Runtime hand pipeline, including initially held/contacting poses, visible neutral/reclosing, and late receipts after fresh live input. Keep separate production-5000-ms absent-receipt cases; shortened fixture deadlines do not replace them.

## Targeted commands and CI-critical steps

Use the assigned external task folder for all scratch/logs/build output. Discover its real filesystem short spelling, then choose short actual canonical fixture names beneath it; do not rely on an alias alone, create junctions or move output elsewhere. Set `ROOT` to that task path, with distinct `n/c/p/e` subdirectories; discover existing `CMAKE`, `GENERATOR`, `DEPS`, `XRB_TEST_BROWSER` and any required prepared `XRB_TEST_NATIVE_WORKSPACE` normally. Do not treat skipped native/browser fixtures as passing.

```text
pnpm --dir packages/runtime exec tsx --test test/runtime-recorded-hands-pointer.test.ts test/recorded-hands-native.test.ts test/recorded-mouse-native.test.ts test/recorded-input-native.test.ts
node --test embedded/plugins/hand-recorder/test/input-reader.test.mjs embedded/plugins/hand-recorder/test/playback.test.mjs embedded/plugins/hand-recorder/test/mouse-playback.test.mjs
node --test packages/control-panel/test/recorded-input.test.ts packages/control-panel/test/managed-recorded-input.test.ts packages/control-panel/test/recorded-input-socket.test.ts packages/control-panel/test/recorded-input-policy.test.ts packages/control-panel/test/recorder-playback.test.ts packages/plugin-api/test/recorded-input.test.ts packages/plugin-api/test/surface.test.ts
node --test packages/control-panel/test/hands-recorded-input.test.ts packages/control-panel/test/recorder-playback-browser.test.ts
pnpm check:types
pnpm check:names
node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs
node --test packages/control-panel/test/prerequisite-producer.test.ts packages/control-panel/test/prerequisite-delivery.test.ts
"$CMAKE" -S native/host -B "$ROOT/n" -G "$GENERATOR" -A x64 -DXRB_THIRD_PARTY="$DEPS"
"$CMAKE" --build "$ROOT/n" --config Release --clean-first --parallel
"$ROOT/n/Release/recorded-lane-tests.exe"
"$ROOT/n/Release/recorded-mouse-tests.exe"
"$ROOT/n/Release/recorded-hands-tests.exe"
"$ROOT/n/Release/recorded-input-authority-tests.exe"
XRB_TEST_ROOT="$ROOT/c" XRB_TEST_RECORDED_INPUT_HOST="$ROOT/n/Release" node --test --test-concurrency=1 packages/control-panel/test/recorded-input-cef.fixture.ts
XRB_TEST_ROOT="$ROOT/d" XRB_DELIVERED_INPUT_FIXTURE="$ROOT/n/Release/delivered-input-tests.exe" node --test --test-concurrency=1 packages/control-panel/test/delivered-input-native.fixture.ts
XRB_TEST_ROOT="$ROOT/p" node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts
XRB_TEST_ROOT="$ROOT/e" node --test --test-concurrency=1 packages/control-panel/test/native-build.fixture.ts packages/control-panel/test/embedded-workflows.fixture.ts packages/control-panel/test/service-artifacts.test.ts packages/control-panel/test/package-staging.test.ts packages/control-panel/test/project-provider-settings.test.ts packages/control-panel/test/cache-maintenance.test.ts
```

Audit changed native sources/CMake before recomputing the prerequisite-producer fingerprint; never loosen that pin. The clean build covers every native target, including CEF, delivered-input and isolated-desktop runners. Public-build and embedded-boundary fixtures must use short real paths and unchanged containment assertions. Run only these relevant checks, not the full suite. Publish small increments and report exact commands/results/gaps; stop all disposable app/server instances before handoff.

## Risks / Trade-offs

- Cross-kind frontier mistakes → metadata transition validation, equal-time/sparse/empty tests and the existing 0/32/16 strict-source regression with interleaved mouse events.
- A hung kind prevents another's cleanup → independent bounded work plus the two-kind failure table and actual fresh-live assertions.
- Target resolution changes old behavior → passive unique-target selection and single-kind/standalone regressions; no UI or capture migration.
- Synthetic success is mistaken for physical acceptance → writer fixtures only, no tracker claim; physical acceptance remains the owner's later check.

## Migration Plan

No file/settings migration or capture change. Additive negotiated metadata retains old single-kind calls; incompatible peers refuse mixed playback before gates. Rollback restores mixed refusal while preserving recordings and both existing adapters. Documentation must distinguish delivered mixed playback from still-deferred keyboard and any physical acceptance gap.
