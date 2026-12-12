# Design

## Parked 2026-12-12

The person has deferred keyboard replay: the recorder is narrowed to mouse and hands for now, and every interface stays input-agnostic so keyboard can be added later without redesign. Work on this change stopped mid outcome 3. Nothing is thrown away; this section says where it stands.

- **Moved out.** Outcome 1 (the mouse hardening F1–F3, commit `0c78727e`, approved in `C:/Users/tprokopiev/.crew/tasks/replay-keyboard-review-1/report.md`) and the mouse parts of `6f781aef` (the strengthened tests T1–T3) move to their own pull request, on branch `fix/recorder-mouse-replay-hardening`.
- **Done: outcome 2**, the pure keyboard model (`recorded-keyboard-source.ts`), the storage projection, the normalizer refusals and the digital reconstruction, with tests.
  - Reviewed in `C:/Users/tprokopiev/.crew/tasks/replay-keyboard-review-2/report.md`: CHANGES NEEDED for B1 and B2.
  - Fixed in `8afa8541`, together with review follow-ups F1, F4 and F5. This fix is **not yet re-reviewed**.
  - `c30d1e1b` adds the runtime keypress fallback for review F2 (see below), with pure tests.
- **Half-done: outcome 3.**
  - `08826788`: the bridge's mouse machinery generalized into one per-kind `Lane<Policy, Plan>`. All mouse CEF cases passed, including a new D1 case.
  - `e413b53c`: the CEF-free native policy `recorded_keyboard.{h,cpp}` and `recorded-keyboard-tests`, which pass.
  - `f459332c` (WIP): the keyboard lane in the bridge (guard observer, key facts, real `SendKeyEvent`/Ime calls, CEF logical focus ownership, live fence).
  - The parking WIP commit adds:
    - `main.cpp` live key/IME fence wiring (the keyboard mode is still undeclared);
    - fixture `live-key`/`live-ime` commands through the lane;
    - a first `createNativeKeyboardAdapter` with the per-kind `connectNativeRecordedInput` lane (`NativeMouseLane` kept as an alias) and adapter tests;
    - the fixture page bound to the real keyboard adapter.
  - Nothing of it has been through the real CEF keyboard cases. The producer pin is stale, so the producer test is red until it is refreshed.
- **Route probe (pinned CEF).** Raw traces are in `C:/Users/tprokopiev/.crew/tasks/recorder-replay-keyboard/route-probe.json` and `probe-f2.json`.
  - `RAWKEYDOWN` gives keydown; `CHAR` gives keypress, then beforeinput/input in an editable; a CHAR after a prevented keydown dispatches nothing; `KEYUP` gives keyup.
  - `ImeSetComposition` gives trusted compositionstart/update/beforeinput/input; `ImeCommitText` and `ImeCancelComposition` dispatch `compositionend` **untrusted**.
  - `SetFocus` gives trusted focus/blur.
  - Enter on a `<button>` and implicit form submit happen only on the CHAR (keypress). Space activates a button on keyup, but scrolls the page only on its CHAR.
  - `VK_PROCESSKEY` with the Backspace scan code makes no second edit.
- **Open review follow-ups.**
  - **F2** (`replay-keyboard-review-2/report.md`), keypress-dependent defaults: decided as a keypress fallback (a delivered keydown with no text record gets its own CHAR before the next key record). It is implemented in native (`Policy::keyChar`) and the runtime (`c30d1e1b`). This design's decision 3 and the docs are not yet updated, and there is no CEF proof yet.
  - **F3** (same report), keys during composition: sent as `VK_PROCESSKEY` natively (tested). The differential oracle proof is missing.
  - **D1** (`replay-keyboard-review-1/report.md`), a takeover in flight when the core lane is lost: decided in `08826788`. Lost cleanup is bounded by the shared deadline, then ownership ends; this is covered by a real CEF case.
- The full handoff state is in `C:/Users/tprokopiev/.crew/tasks/recorder-replay-keyboard/report.md` and `report-session1.md`.

## Start here

### Goal and binding decisions

Make one synthetic v3 **keyboard** track replay into the **already-running managed Desktop app** as real delivered input:

- key down and up, with code, key, location, modifiers and repeat;
- typing, delivered as typing;
- IME composition and commit.

Delivery goes through the merged authority, the broker and the ordered native lane, on the one shared clock, with exact consumer receipts. Before any keyboard work, fix PR 193's approving-review follow-ups F1–F3 (`C:/Users/tprokopiev/.crew/tasks/recorder-replay-mouse-review-2/report.md`). The base is `692dad844bd603c12c75da679f4f3885550d05a8`.

Binding decisions (from `recorder-any-input/decisions.md` and contract revision 4, C1–C9; pin both deliberately):

- Replay means the same input again into the running app. Seek rewinds the recording position, never app state.
- Typing is recorded and replayed as typing. No field filtering, and secure fields are included. Fixtures use synthetic text only.
- Each text transaction has exactly one authoritative delivery route (C2). Nothing is typed twice. Historical text, repeats and commits are never retyped (C6).
- Pause, seek/range, Stop/Out, focus loss and consumer or lane loss cancel replay-owned keys, modifiers and composition. Cancellation does not activate anything and is acknowledged (C7). Focus loss is a gap, never an implicit Pause (C5, decision 8).
- No OS hooks, OS key polling or OS input injection. No OS window activation. No clipboard reads or writes.
- Synthetic clips only, built with the existing v3 writer and read by the sole reader. Nothing depends on unmerged capture work. No hands, no mixed transport, no new UI, no tracker, no device. Never touch ports 5192–5195.

**Reuse the mouse structure; do not fork it.** PR 193 built a policy/guard/transaction structure:

- a CEF-free `Policy`;
- `MouseTx` kinds Consumer, Blur, Takeover and Lost;
- one data association and one reserved cancellation association;
- a private pre-app guard with arm/done tokens;
- takeover of the live hold at adoption, native-owned cleanup on lane loss, and whole-clip preflight refusal.

Generalize that structure into one per-kind lane (decision 2). Keyboard is the second instance of it, not a copy.

### Read these files and functions first

| Area | Exact starting points |
| --- | --- |
| Review follow-ups | `recorder-replay-mouse-review-2/report.md` F1–F3; `native/host/src/recorded_input_bridge.cpp`: `Impl::core` (`type == "cancel"`, adopt branch), `mouseFailed`, `mouseDone`, `mouseLost`, `BrowserBridge::mouseFocusLost`, `injectMouse` (DevTools `modifiers`), `kMouseGuard`; `recorded_mouse.cpp`: `Policy::cancel/takeover`, `kCleanup` |
| Mouse slice to mirror | `openspec/changes/archive/2026-12-12-managed-native-mouse-replay/design.md`; `native/host/src/recorded_mouse.{h,cpp}`; `native/host/tests/recorded_mouse_tests.cpp`; `packages/runtime/src/recorded-mouse-source.ts`, `recorded-mouse-native.ts` |
| Keyboard data | `packages/runtime/src/recorded-input.ts`: `RecordedKeyboard`, `keyboard()` codec (64 KiB, text ≤16,384 UTF-16 units); `recorded-input-source.ts`: `RecordedDigitalState.apply` key/text branches, `modifierKey`; `docs/recorded-input.md` keyboard codec paragraph (`route: key` and `route: text`) |
| Storage keyboard | `embedded/plugins/hand-recorder/input-format.mjs`: `validateEvent` (key down/up `{code,key,layout,location,repeat,modifiers}`; text `{transactionId,transactionSequence,phase,route,text,inputType,isComposing}`), `validateTrack` bounds (keyboard ≤128 KiB per event, text ≤64 KiB) |
| What capture will produce | `native/host/src/delivered_observer.h`: `keyboard()`, `text()`, `settle()`, `mods()`; `docs/desktop-delivered-input.md` |
| Live key and IME entry | `native/host/src/main.cpp`: `presenter.onKey`, `presenter.onIme`, `presenter.onFocus`, `BrowserBridge::create` modes lambda; `cef_client.h`: `HostClient::key`, `ime`, `imeCompose/imeCommit/imeCancel`, `focus`, `OnAfterCreated` `SetFocus` |
| Consumer and lane | `packages/runtime/src/managed-recorded-input.ts`: `ManagedInputKindAdapter`; `recorded-input-native.ts`: `connectNativeRecordedInput`, `NativeMouseLane`; `packages/runtime/src/index.ts`: `nativeMouse` construction |
| Recorder backend | `embedded/plugins/hand-recorder/playback-normalize.mjs` (`playbackNormalizer`, `mouseState`, `mouseEvent`); `playback.mjs`: `historyCheckpoint`, `reconstruct`, `MOUSE_HISTORY_RECORDS`; `test/mouse-playback.test.mjs` |
| Tests and build traps | `packages/control-panel/test/recorded-input-cef.fixture.ts` (mouse cases, round trips), `recorded-input-cef-page.ts`; `native/host/tests/recorded_input_cef_main.cpp` stdin commands; `native/host/CMakeLists.txt` (`recorded-mouse-tests`, `recorded-input-cef-tests`); `packages/control-panel/src/prerequisite-producer.ts`; `docs/ci-build-gates.md`; `.github/workflows/ci.yml` (native job "Ordered recorded-input actual CEF consumer boundary") |

### Implementation checkpoints and done criteria

These commands are prospective. Disposable output goes outside the working copy, through a **short** `XRB_TEST_ROOT`, because Windows paths have length limits; for example `C:/xt/kb`, or a short folder under the crew task folder. Use loopback ports allocated automatically. Every fixture joins its own processes. Do not run the full local suite.

1. **Mouse follow-ups (F1–F3).** Done when:
   - each follow-up has a failing-first regression that now passes;
   - the existing mouse cases are unchanged.

   Run `recorded-mouse-tests.exe` and the CEF fixture with `--test-name-pattern='real CEF mouse'`.
2. **Pure keyboard model and storage projection.** Add **new** `packages/runtime/src/recorded-keyboard-source.ts` with `test/recorded-keyboard-source.test.ts`, and the recorder keyboard branch with **new** `embedded/plugins/hand-recorder/test/keyboard-playback.test.mjs`. Done when:
   - the projection table, the delivery-route table, checkpoint translation, reconstruction, the started-in-generation rule and preflight refusals are pure and tested;
   - writer → sole reader → normalizer round trips pass;
   - no native mode is advertised.
3. **Native keyboard delivery, cancellation and fence, still unadvertised in production.** Start with the **route probe** (decision 4): record the real trusted DOM trace for each CEF route in the pinned CEF before writing guard expectations. Add **new** `native/host/src/recorded_keyboard.{h,cpp}` (CEF-free), **new** `tests/recorded_keyboard_tests.cpp` and the `recorded-keyboard-tests` target, then the keyboard lane in the bridge. Done when the real CEF cases in the acceptance matrix pass, including the **differential oracle**. If a route has no trusted observable, it must not be timed out as a success: plan it as state-derived empty, or refuse it.
4. **Production registration and reader-backed round trip.** Add **new** `packages/runtime/src/recorded-keyboard-native.ts` with tests. Register in `main.cpp` and `index.ts` last. Add complete and verified-incomplete keyboard round trips and update the docs. Done when every CI-critical check below passes.

### CI-critical commands and provenance

- `pnpm check:types` and `pnpm check:names`. Do not hide new files from strict types, and do not loosen the name guard.
- `pnpm --filter @xr-build/module-boundaries test` and `node --test tools/module-boundaries/entries.test.mjs packages/plugin-api/test/surface.test.ts`. Embedded code must not import runtime, core or panel source. Use only declared package exports. Make no public API surface change unless it is reviewed and inventoried. This slice plans none.
- **Prerequisite-producer pin.** Every host source, test, CMake or testpage edit changes `hostPaths(...).sources`. Then:
  - review the complete producer delta;
  - refresh `REVIEWED_PREREQUISITE_PRODUCER` deliberately, with a review note (current: `ce905a2ba7d6f06429b9d0639beae36042077b55e120439b092ad5488a3b7216`);
  - recompute it with `prerequisiteProducerFingerprint`;
  - reconstruct the old hash independently in a disposable copy by restoring only the changed inputs.

  Run `node --test packages/control-panel/test/prerequisite-producer.test.ts packages/control-panel/test/prerequisite-delivery.test.ts`. The Rebuild metadata test must pass.
- **Public-build fixtures.** Run `node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts`. This is not native or CEF evidence.
- **Owner tests.** Run `XRB_PLUGIN_API="$PWD/packages/plugin-api/index.ts" node --test embedded/plugins/hand-recorder/test/keyboard-playback.test.mjs embedded/plugins/hand-recorder/test/mouse-playback.test.mjs embedded/plugins/hand-recorder/test/playback.test.mjs`.
- **Embedded boundaries.** Run `XRB_TEST_ROOT=<short> node --test --test-concurrency=1 packages/control-panel/test/embedded-workspace.test.ts packages/control-panel/test/embedded-recipe.test.ts packages/control-panel/test/embedded-projects.test.ts packages/control-panel/test/embedded-workflows.fixture.ts`. CI's **Embedded public boundaries** job also runs `pnpm test:embedded --workspace=<root>`. Leave that broad lane to CI.
- **Focused regressions.** Run `node --test packages/runtime/test/recorded-keyboard-source.test.ts packages/runtime/test/recorded-keyboard-native.test.ts packages/runtime/test/recorded-mouse-source.test.ts packages/runtime/test/recorded-mouse-native.test.ts packages/runtime/test/recorded-input-source.test.ts packages/runtime/test/recorded-input-native.test.ts packages/control-panel/test/managed-recorded-input.test.ts packages/control-panel/test/recorded-input.test.ts packages/control-panel/test/recorder-playback.test.ts`.
- **Every native target built fresh.** Use the installed Visual Studio x64 environment and its CMake.
  - Configure: `cmake -S native/host -B <short>/hb -G "<installed VS generator>" -A x64 -DXRB_THIRD_PARTY=<core deps>`. Record the generator and compiler used.
  - Build: `cmake --build <short>/hb --config Release --target app-host recorded-keyboard-tests recorded-mouse-tests recorded-input-authority-tests recorded-input-cef-tests delivered-input-tests`.
  - Run `recorded-keyboard-tests.exe`, `recorded-mouse-tests.exe` and `recorded-input-authority-tests.exe`.
  - Never launch the user's host or `host-tests.exe`.
- **Recorded-input CEF fixture.** Run `XRB_TEST_ROOT=<short> XRB_TEST_RECORDED_INPUT_HOST=<short>/hb/Release node --test --test-concurrency=1 packages/control-panel/test/recorded-input-cef.fixture.ts`.
  - Because the `presenter.onKey`/`client` key path changes, also run `XRB_DELIVERED_INPUT_FIXTURE=<short>/hb/Release/delivered-input-tests.exe XRB_TEST_ROOT=<short> node --test --test-concurrency=1 packages/control-panel/test/delivered-input-native.fixture.ts`.
  - A skipped fixture test is a reported gap, never a pass. PR CI does not build the real host by default; green public-build CI does not close this gap.

## Context

Gaps observed on main, which this change must close:

- `main.cpp` declares only `mouse/app-mouse-v1/default`, and the runtime registers only `createNativeMouseAdapter`. The keyboard registries are empty.
- The normalizer refuses every supported kind except hands and mouse. `playback.mjs` uses checkpoint reconstruction only when `kind === 'mouse'`.
- Storage and normalized keyboard data differ:
  - storage keys carry `layout` and integer `modifiers`, but no transaction link;
  - storage text has a string `transactionId`, an integer `transactionSequence`, phases `intent|character|composition|commit|cancel` and routes `native-default|committed-edit`;
  - normalized text has a numeric `transactionId`, phases `start|update|commit|cancel`, routes `key|text` and `compositionId`.

  A checked, explicit translator is required.
- The capture observer opens compositions with route `native-default` and uses `committed-edit` only for paste or for an edit without a key transaction. So the route alone does not identify a composition: the delivery decision must also use `inputType` and `isComposing`.
- The live path (`HostClient::key`) sends `RAWKEYDOWN`, `CHAR` and `KEYUP` from Win32 messages, with modifiers read through `GetKeyState`. Replay must use recorded modifiers. In a managed Desktop run, CEF page focus follows the OS window (`SetFocus(focused_)`), and an off-screen browser gets key events only while focused.
- `RecordedDigitalState` (a published helper) emits text effects only for `route: text`. Its semantics are pinned by conformance cases, so it is wrapped, not changed.
- PR 193 follow-ups:
  - F1: a takeover has no deadline of its own.
  - F2: the DevTools `Input.dispatchMouseEvent` `modifiers` field (Alt 1, Ctrl 2, Meta 4, Shift 8) cannot carry CapsLock.
  - F3: a chord cancel lets the cleanup `pointermove` through untagged.

## Goals / Non-Goals

**Goals:**

- real CEF key, char and IME delivery with exact applied receipts;
- exactly-once typing;
- silent bounded reconstruction;
- no stuck keys, modifiers or composition;
- no cleanup activation;
- a truthful live return;
- the three mouse hardening fixes.

**Non-Goals:**

- capture or producer changes, or a file-format change;
- mixed-kind transport or selector integration, or drawer target selection (`server.mjs` is unchanged);
- managed Hands;
- reproducing paste, drag and drop, or clipboard shortcuts;
- OS-level IME candidate UI, or dead-key composition through the OS;
- layout conversion;
- new UI, app-state rollback, or patching global clocks.

## Decisions

### 0. Review follow-ups first (F1–F3)

- **F1.** A takeover's adopt operation ends when the core sends `cancel` for that operation, or when a native deadline fires: five wall seconds (`CefPostDelayedTask`, bound to the transaction token). Either one abandons the takeover:
  - reset `mouseTx[1]`, then `mouseAbandon(id, true)`;
  - the gate is released and live input stays muted until neutral evidence;
  - a late armed or done receipt is ignored by token.

  Regressions:
  - a policy test;
  - a real CEF case using a **fixture-only** `guard-hold` stdin command in `recorded-input-cef-tests.exe` that withholds the guard receipt: the adopt times out or is cancelled, the gate is free, the next adoption is not `source-busy`, and live input returns after neutral.
- **F2.** Refuse rather than carry, because CDP has no CapsLock bit. A mouse event refuses with `unrepresentable-modifiers` when CapsLock is set and the event will take the DevTools route, meaning any of: `buttons & 24`, `button >= 3`, or a non-integral wheel delta. The refusal is enforced in three places:
  - whole-clip preflight (`playback-normalize.mjs` `mouseEvent`);
  - `recordedMouseRefusal`;
  - natively, in `Policy::action` (it throws if `devtools && kCapsLock`).

  CEF-route events keep CapsLock as today.
- **F3.** Suppress, rather than only document. While a cancellation or takeover plan is armed, the guard also stops `pointermove` and `mousemove` before app listeners: they are cleanup artifacts, because live mouse is gated. Counting the `expect` list is unchanged. Regression: a real CEF Stop during back+left yields exactly one tagged `pointercancel` plus `lostpointercapture`, with no `pointermove`, up, click or auxclick.

### 1. Storage → normalized projection (recorder normalizer)

A keyboard track is admitted only when:

- the target supports `keyboard`/`app-keyboard-v1`/`mode:default` with `stateRecords:1`;
- capture stage is `accepted-app-input` and fidelity is `app-delivered` (the same convention as mouse);
- `bounds.eventBytes` is at most the 64-KiB codec limit.

More than one admitted keyboard track refuses, because there is one Desktop keyboard. The mapping is stateless, one record at a time:

| Storage | Normalized `RecordedKeyboard` |
| --- | --- |
| key `type` down/up, `code`, `key`, `location`, `repeat` | `type:'key'`, `action`, same fields; `transactionId:null`, `route:'key'` |
| integer `modifiers` bits 1/2/4/8/16 | `shift/ctrl/alt/meta/capsLock`; `numLock:false`, never fabricated |
| key `layout` | not transported; it stays in the immutable file as provenance, and the receipt check (decision 4) is the layout guard |
| text `transactionSequence` | `transactionId` (a positive increasing integer, the same for every record of the transaction) |
| text `route` `native-default` / `committed-edit` | `route` `key` / `text` |
| `phase` | `intent` → `start`, except `update` when `isComposing`; `composition` with `inputType:'compositionstart'` → `start`; other `composition`/`character` → `update`; `commit`/`cancel` unchanged |
| composition family (`inputType` starting with `composition`, or `insertCompositionText`/`deleteCompositionText`, or `isComposing`) | `compositionId: 'ime-<transactionSequence>'`; otherwise `null` |
| checkpoint, focus, cancel, gap, clock-segment | ordered state records, as for mouse |

**Keyboard checkpoint convention**, added to `docs/recorded-input.md` alongside the mouse convention:

- held labels are `key:<code>` (at most 256);
- modifier bits are the same as mouse;
- `focus` is `true`, `false` or `null` (unknown);
- `capture` must be `null`;
- `composition` is the provisional text, or `null`.

Unknown labels or a non-null capture refuse. This convention belongs to the replay bridge; it is not a claim about the capture producer.

### 2. One per-kind native lane: generalize `MouseTx`, do not fork it

In `recorded_input_bridge.cpp`, turn the mouse-only members into a `KindLane` template or struct, and instantiate it for `mouse` and for `keyboard`. A `KindLane` holds:

- `policy`, `scope`, `tx[2]` and `token`;
- `Tx{Consumer, Blur, Takeover, Lost}`;
- `start`, `armed`, `done`, `failed`, `abandon` and `lost`.

The IPC packet `type` is `mouse` or `keyboard`, each with its own `data` and `cancel` slot. Renderer `RendererBridge` slot flags become per kind. Mouse behaviour must stay byte-for-byte the same: all existing mouse policy and CEF cases are the regression for the refactor and must pass before any keyboard sink is added.

The private guard keeps one closure. Its `armed` slot becomes armed-per-kind. It listens in capture phase on `window` for:

- the existing mouse types;
- `keydown`, `keyup`, `keypress`, `beforeinput`, `input`, and `compositionstart`/`update`/`end`.

Receipts stay token-bound. The keyboard receipt carries bounded observed key facts (`type, code, key, location, repeat, modifier bits, defaultPrevented`) for at most 32 events, within a 4-KiB receipt bound. The existing 256-byte mouse receipt bound stays.

`BrowserBridge` gains:

- `liveKey(const keyboard::LiveKey&)` and `liveIme(...)`, each returning false while gated (input is tracked, not delivered);
- `inputFocusLost()`, which replaces `mouseFocusLost`: it cancels every gated kind, and its existing callers are updated;
- `keyboardOwnsFocus()`.

Native mode declaration in `main.cpp`: `{kind:'keyboard', schema:'app-keyboard-v1', mode:'default', available: sel.keyboard, reason: sel.keyboard ? '' : 'keyboard-disabled'}`.

### 3. Exactly one delivery route per transaction

The new runtime `RecordedKeyboardState` wraps `RecordedDigitalState` for held keys, blocked keys, modifier masking and route-conflict bookkeeping. It owns this pure delivery table. Every other record is **evidence-only**: it is acknowledged through the same global credit with `dispatched:0`, and nothing is sent natively.

| Record | Native delivery (CEF, the same entry points as live input) |
| --- | --- |
| key down/up delivered by the digital state | `SendKeyEvent` `RAWKEYDOWN` / `KEYUP` (decision 4 fields) |
| `route:key`, `start`, not composing, `inputType` `insertText` | one `KEYEVENT_CHAR` per UTF-16 unit of the recorded text: the committed text, not a guess from the key |
| `route:key`, `start`, `insertParagraph`/`insertLineBreak` | one `KEYEVENT_CHAR` `'\r'`, carrying the current effective modifiers |
| composition `update` from `compositionupdate` | `ImeSetComposition(text, caret at end)` |
| composition `commit` from `compositionend` | `ImeCommitText(text)` |
| composition `cancel` | `ImeCancelComposition()` |
| `route:text`, `start`, not composing, `insertText` (for example an emoji panel) | `ImeCommitText(text)` |

Other rules of the table:

- Other `route:key` inputTypes (`delete*`, `history*`, `format*`) come from the replayed keydown's native default, so they are evidence-only. The differential oracle proves this.
- A text record delivers only if its transaction's `start` was delivered in the current timeline generation. Silent or blocked starts block the whole transaction.
- A `CHAR` delivers only if the most recent keydown in this generation was delivered, not blocked.
- If the preceding keydown's receipt reported `defaultPrevented`, the `CHAR` is planned empty and the receipt reports `suppressed:true`. This mirrors Chromium dropping chars after a consumed keydown, and the probe must confirm it.

**Whole-clip preflight refusals** (normalizer, `recordedKeyboardRefusal` and the native policy). Each refusal happens before any gate:

- `route:text` inputTypes other than composition or plain `insertText`, such as `insertFromPaste`, `insertFromDrop` or `insertReplacementText`;
- clipboard shortcuts: Ctrl or Meta with `KeyC`, `KeyV` or `KeyX`; `Shift+Insert`; `Ctrl+Insert`; `Shift+Delete`. Replay never touches the OS clipboard;
- a `code` outside the bounded scan-code table (decision 4);
- `CHAR` text that is empty, longer than 32 units, a control character or a lone surrogate;
- `numLock`;
- more than one keyboard track, or a mixed supported kind.

### 4. Native key fields, receipts and the route probe

The `keyboard::Policy` in `recorded_keyboard.{h,cpp}` is CEF-free and mirrors `mouse::Policy`, with `acquire`, `action`, `cancel`, `takeover`, `release` and `live`. It maps a key event as follows:

- `code` maps to Windows scan code plus E0 extension, and to a virtual-key code, through one bounded static table covering the US physical codes: letters, digits, F1–F24, punctuation, editing and navigation keys, left/right modifiers, CapsLock, Numpad keys, `ContextMenu` and `IntlBackslash`;
- recorded and masked modifiers map to `EVENTFLAG_SHIFT_DOWN`, `CONTROL_DOWN`, `ALT_DOWN`, `COMMAND_DOWN` and `CAPS_LOCK_ON`, plus `IS_LEFT`/`IS_RIGHT`/`IS_KEY_PAD` from `location`, plus `IS_REPEAT`;
- `is_system_key` is set for Alt without Ctrl, and for F10;
- `GetKeyState` is never read for replay.

The normalizer exports its admitted code list. The CEF fixture plays every listed code and asserts that the trusted keydown carries the same `code`. That makes the table and the list one checked contract.

**Route probe (the first step of checkpoint 3).** Record, in the pinned CEF, the trusted DOM trace of each route before writing any guard expectation:

- `RAWKEYDOWN`, `KEYUP` and `CHAR`;
- `CHAR` after a prevented keydown;
- `ImeSetComposition`, `ImeCommitText` (with and without a composition) and `ImeCancelComposition`;
- `SetFocus`.

Expectations come from the observed trace: for example, `CHAR` → `keypress` or `beforeinput`. The documentation says Chromium dispatches `compositionend` untrusted, so a route whose only effect is untrusted needs one of:

- a state-derived empty plan;
- a following observable step in the same plan;
- refusal.

A timeout is never a success.

The receipt compares the observed `code`, `location`, `repeat` and effective modifiers with the plan, and also `key` when the effective modifiers equal the recorded ones. A mismatch fails the lease with `keyboard-layout-mismatch` after cancellation. The `key` the app sees comes from Chromium and the current OS layout, exactly as for live input. The clip's `layout` is provenance only.

### 5. Logical page focus is owned by the keyboard lease

Play is pressed in the panel, so the app window is usually not the foreground window, and an unfocused off-screen browser drops key events. The decision:

- At keyboard gate acquisition, native code sets **CEF page focus** with `CefBrowserHost::SetFocus(true)` on the windowless host only. This is never `SetForegroundWindow`, window activation or OS focus.
- While the lease is active, `presenter.onFocus` still updates the live `focused_` state and the delivered-input observation, but it does not toggle CEF focus.
- At release, CEF focus returns to the live window's focus state.
- The app can observe `focus` and `blur` around the lease. This is documented as an observable consequence, not a rollback.

Recorded blur or focus boundaries cancel owned state (a gap) and do not change page focus.

**This is the one decision that is not already in the contract text; the coordinator should confirm it.** The alternative is to require the person to focus the app window before Play, which makes typing replay fail when the person drives playback from the panel.

### 6. Cancellation without activation, and takeover

On adoption, Pause, seek/range, Stop/Out, failure, recorded blur, cancel or gap records, live app focus loss (`inputFocusLost`), and core-lane or consumer loss, native code runs the cancellation plan under the armed guard:

1. `ImeCancelComposition`, if replay has a composition open. It never commits.
2. `KEYUP` for every replay-held non-modifier key.
3. `KEYUP` for each held modifier, with flags decreasing to neutral.

The guard handles cleanup events as follows:

- each cleanup `keyup` keeps propagating, because app listeners must learn the key is up, or the app's own key state would stick. The guard tags it `recordedInputCancel: true` (the property is defined before app listeners run) and cancels its default, so Space or Enter on a focused button cannot activate it;
- any `keypress`, `beforeinput` or `input` caused by cleanup is stopped and prevented.

Held keys are blocked afterwards: only a fresh down presses again, and Resume does not re-press anything. App-defined reactions to a keyup are app side effects and are documented, not rolled back.

**Takeover.** At adoption, the keys the app actually received from live input, and a live composition that was delivered, are cancelled through the same plan before the adoption is forwarded to the renderer. If cleanup is unverified, the adoption refuses with `cleanup-unverified`. F1's deadline also applies to the keyboard takeover, through the shared lane.

**Lost.** On core-lane loss, native code cleans up the still-reachable document, as for mouse.

### 7. Live keyboard fence and resync

While the keyboard is gated:

- `presenter.onKey` (`WM_KEYDOWN/UP/CHAR` and their SYS variants) and `presenter.onIme` do not reach CEF. IME messages are still consumed, so neither a default IME window nor IME chars appear.
- Native code tracks a bounded app-scoped live state: held keys by scan code plus E0, and whether a live composition is open.
- Two existing shell routes stay live and unmuted: the debug shortcut, which is consumed before `onKey`, and live `Escape`, which is SDK return navigation and is delivered today even when app keyboard input is disabled. Neither counts toward muted state.

Release discards muted work. It reports `resynced` only when no live key is held and no live composition is open. Otherwise it reports `awaiting-live-resync` until neutral evidence arrives (`keyboard-live`), and the adapter then acknowledges the resync. No polling.

### 8. Reconstruction

Generalize `playback.mjs`'s mouse checkpoint branch into a **digital** branch for `mouse` and `keyboard`. The Hands branch stays exactly as it is. The branch:

- takes the latest checkpoint strictly before P, using the existing preceding-double rule;
- silently replays from that checkpoint's offset, including its whole equal-offset group;
- has a budget of at most 65,536 records and five wall seconds; over budget, playback fails and releases.

Silent history:

- records held keys and modifiers as blocked;
- marks every transaction it sees as blocked;
- sends nothing natively: no keys, no chars and no IME calls.

A checkpoint whose `composition` is non-null blocks every transaction that has not started in this generation. Unknown state stays disarmed until neutral evidence.

### 9. Runtime adapter and registration

`createNativeKeyboardAdapter(lane, hooks)` mirrors `createNativeMouseAdapter`:

- `stateRecords: 1`;
- `prepare` checks exactly one track and the route/units/stage;
- `gate` restores the checkpoint as blocked history;
- `adopt` and `control` (pause/seek/range) cancel;
- `release` dispatches the release on the cancel slot.

`connectNativeRecordedInput` generalizes `NativeMouseLane` into a per-kind lane. `NativeMouseLane` stays as an alias.

In `index.ts`, construct the adapter after the runtime is ready, alongside `nativeMouse`, and dispose it on teardown. Audit the SDK `keydown` users (`app-shell.ts`, `ui-sound.ts`, the debug shortcut) for held-key state. None is expected; if some is found, add a source-scoped `cancel` hook. Native and runtime declarations intersect, and core launch policy decides `enabled`, so a disabled keyboard refuses as `kind-disabled`. Hands registries stay empty.

## Targeted acceptance matrix (real CEF unless marked pure)

| Oracle | Evidence |
| --- | --- |
| F1–F3 | The guard withholds its receipt, then cancel or timeout frees the gate with resync honest. CapsLock with back/forward or a fractional wheel refuses in preflight (pure) and natively. A chord Stop produces no untagged `pointermove`. |
| Differential typing | The same page is driven by live production `client->key`/`ime` with synthetic Win32 messages, and then by replay of the equivalent writer-created clip. The trusted traces are identical (types, key, code, location, repeat, modifiers, inputType, data), and so are the final values of a text input, a textarea, a contenteditable element and a password field. Covered: Shift capitals, Enter, Backspace, arrows, a repeat burst and Ctrl+A. |
| Exactly once | Every text-table row types once. Evidence-only records dispatch nothing. A prevented keydown suppresses its `CHAR`. An app-prevented `beforeinput` stays prevented. A duplicate receipt does not redispatch. |
| IME | Synthetic compose → update → commit inserts the committed text once. Compose then cancel inserts nothing. Seek into an open composition never commits historical text (pure plus CEF). |
| Cancellation | Parameterized over Pause, seek, range, Stop, Out inside a gap, recorded blur/cancel/gap, live focus loss, lane loss, consumer loss and context replacement, while a key and modifier are held and a composition is open. Expected: only tagged, default-cancelled keyups; no button activation on Space or Enter; no stuck modifier on the next live key; no committed composition text. |
| Reconstruction (pure plus CEF) | A 180-second held Shift plus a later key; a checkpoint at P; an equal-offset group; an unknown checkpoint; history over budget. Zero native actions during reconstruction, then neutral followed by a fresh down types normally. |
| Live boundary | Live keys and IME are muted while leased but tracked. A key held at release gives `awaiting-live-resync` until its up. A live key or composition held at adoption is taken over. Escape and the debug shortcut stay live. No OS focus activation; CEF focus returns at release. |
| Refusals | Paste, drop and replacement inputTypes, clipboard shortcuts, unknown codes, bad `CHAR` text, NumLock, two keyboard tracks and a mixed mouse+keyboard clip all refuse before any gate. |
| Sole-reader round trip | Complete and verified-incomplete v3 keyboard clips run through the selected reader, normalizer, backend (injected target), real broker and real CEF sink. Hands stays reported unsupported. Every process and server is joined. |
| Conformance | Bind the published `keyboard` subset (`seek-minute-long-hold`, `typing-once-including-editable-secure-fixture`) and the digital common cases to the real adapter seam. |

## What must not change

- Mouse delivery semantics and every existing mouse, authority and lane test, apart from the three intended F1–F3 behaviours.
- Hands warm-up, the standalone Hands target, `server.mjs` target selection, `browser.mjs`/CSS, the drawer and the transport.
- The `RecordedDigitalState` published semantics and conformance bundle contents.
- Codecs, file format, writer and reader validation, and the v3 version.
- `delivered_observer.h` observation behaviour and its fixture.
- The debug shortcut, live Escape navigation, presenter mouse paths, `GetKeyState` use for **live** keys, and every unrelated input kind.
- Launch input policy (`sel.keyboard` stays authoritative), the published API surface, and existing producer/dependency pins other than the reviewed producer pin.

## Risks / Trade-offs

- **CEF key and IME traces differ from assumptions.** The route probe comes first and the differential oracle is the hard gate. Unprovable routes refuse.
- **Layout-dependent `key`.** The receipt check fails closed instead of delivering silently wrong keys. Layout conversion is out of scope.
- **Logical CEF focus is app-observable.** It is documented. It is needed so that Play from the panel types into the app, and the coordinator confirms it (decision 5).
- **Refactoring the mouse lane can regress mouse.** The refactor lands with no keyboard behaviour and must pass the full mouse CEF set first.
- **Mixed clips now refuse.** This is honest until the mixed-transport slice, and no real clips exist yet.

## Migration Plan

There is no file, settings or schema migration. Land the backend and guards before advertising keyboard support, and register in both registries last. Rollback withdraws the keyboard declaration. Files, ranges and app state stay untouched.
