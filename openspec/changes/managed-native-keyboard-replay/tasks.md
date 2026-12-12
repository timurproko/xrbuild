# Tasks

The four task groups match the four PR Implementation outcomes one-for-one, in the same order. All checks use synthetic data only. For exact read points, commands, done criteria and CI-critical steps, see the "Start here" section of design.md.

## 1. Mouse replay hardening from the PR 193 review (F1–F3)

- [x] 1.1 Abandon a mouse takeover when its adopt operation is cancelled or misses a five-second native deadline bound to its token, keeping live resync. Add a policy regression and a real CEF regression using the fixture-only guard-hold command: the gate frees, the next adoption is not source-busy, and live input returns after neutral.
- [x] 1.2 Refuse CapsLock on mouse events that take the DevTools route (back/forward state or fractional wheel) in whole-clip preflight, in `recordedMouseRefusal` and in the native policy. Add owner, pure and native regressions, and document the refusal.
- [x] 1.3 Make the guard suppress cleanup `pointermove`/`mousemove` while a cancellation or takeover plan is armed. Add a real CEF regression: Stop during a back+left hold shows exactly one tagged pointercancel, no untagged pointermove, and no up, click or auxclick.

## 2. Keyboard model, storage projection and reconstruction

- [ ] 2.1 Add `recorded-keyboard-source.ts`, which wraps `RecordedDigitalState` and contains the delivery-route table, the started-in-generation and delivered-keydown rules, the prevented-keydown char suppression input, checkpoint translation (`key:<code>`, modifier bits, composition) and `recordedKeyboardRefusal`. Pass its new pure tests and the unchanged `recorded-input-source` tests.
- [ ] 2.2 Add the keyboard branch of the recorder normalizer: track admission, the stateless projection table, compositionId derivation, preflight refusals (paste, drop and replacement inputTypes, clipboard shortcuts, unknown codes, bad CHAR text, NumLock, several keyboard tracks, mixed kinds) and an exported admitted-code list. Pass new owner `keyboard-playback` tests built with the existing writer and sole reader.
- [ ] 2.3 Generalize the mouse checkpoint reconstruction in `playback.mjs` into a digital branch for mouse and keyboard, leaving Hands unchanged. Pass a 180-second Shift hold, a checkpoint at P, an equal-offset group, an open composition at the checkpoint, unknown state and over-budget history, all with zero delivered actions.
- [ ] 2.4 Bind the published `keyboard` conformance subset and the digital common cases to the keyboard model, without copied expectations. Document which pure results are not native delivery evidence.

## 3. Native keyboard delivery, cancellation and live fence

- [ ] 3.1 Refactor the bridge's mouse-only transaction machinery into one per-kind lane: Tx kinds, one data plus one reserved cancel slot, per-kind guard arming, and the `inputFocusLost` replacement. Mouse behaviour must not change, and every existing mouse policy and CEF case must pass before any keyboard sink is added.
- [ ] 3.2 Run the route probe in the pinned CEF and record the trusted DOM traces for RAWKEYDOWN, KEYUP, CHAR, CHAR after a prevented keydown, the IME set/commit/cancel calls and SetFocus. Fix the guard expectations from those traces, and list every route that has no trusted observable together with how it is handled.
- [ ] 3.3 Add the CEF-free `recorded_keyboard.{h,cpp}` policy and the `recorded-keyboard-tests` target: the scan-code and virtual-key table, flags (modifiers, CapsLock, left/right/keypad, repeat, system key), acquire, action, cancel, takeover, release, live tracking, and bounds. Pass the focused native tests.
- [ ] 3.4 Route planned keyboard input through real CEF `SendKeyEvent` and the Ime calls under guard receipts that carry observed key facts. Fail with `keyboard-layout-mismatch` on a mismatch. Extend the CEF executable and page with fixture-only live key, IME and focus commands, and editable, textarea, contenteditable and password fields.
- [ ] 3.5 Implement cancellation without activation (composition cancel, then tagged, default-cancelled keyups) and takeover of keys and composition the app already received. Pass real CEF Pause, seek, range, Stop, Out, recorded blur/cancel/gap, live focus loss, lane loss, consumer loss and context-replacement cases with no stuck key or modifier, no activation and no committed composition.
- [ ] 3.6 Fence live keyboard and IME input while gated, with bounded app-scoped tracking. Keep Escape and the debug shortcut live. Own CEF logical page focus during the lease and restore the live focus state at release. Pass the mute, held-at-release, takeover and resync cases, and the delivered-input native fixture.
- [ ] 3.7 Review the native input changes and deliberately refresh the prerequisite-producer pin with an auditable old/new comparison. Pass the producer, tamper and Rebuild metadata tests. Build every native target fresh and run their tests.

## 4. Keyboard registration, adapter and reader-backed round trip

- [ ] 4.1 Add `createNativeKeyboardAdapter` and the per-kind `connectNativeRecordedInput` lane, keeping the `NativeMouseLane` alias. Construct the adapter in `index.ts` after the runtime is ready, audit the SDK keydown users, and register the native keyboard mode in `main.cpp` last. Pass adapter tests for absent, old, disabled and unavailable peers, and for teardown.
- [ ] 4.2 Add the real CEF differential typing oracle: the live production key/IME path and replay of the equivalent clip produce identical trusted traces and field values. Also assert that every admitted code is delivered with the same code.
- [ ] 4.3 Add complete and verified-incomplete v3 keyboard round trips through the selected sole reader, the backend with an injected target, the real broker and the real CEF keyboard sink. Cover Pause, seek, Stop and Out, and keep Hands reported unsupported, without changing server target selection, UI or mixed-kind transport.
- [ ] 4.4 Update `docs/recorded-input.md`: the keyboard convention, delivery-route table, refusals, focus ownership, cancellation coverage and limits, and the mouse follow-ups. Pass check:types, check:names, module boundaries, entries and API surface, the focused embedded boundaries with a short XRB_TEST_ROOT, and the public-build fixtures.
- [ ] 4.5 Record the exact targeted results and the native build provenance, and keep skipped native evidence separate from passing checks. Confirm every fixture app and server is stopped and disposable output is outside the working copy. Leave ports 5192–5195, devices and other worktrees untouched.
