# Design: Desktop delivered-input seam

## Context

The coordinator re-scoped PR 189 to implement the missing prerequisite, not clip capture. Keep the existing linked change ID `input-recorder-desktop-capture` to preserve PR continuity; this heading, proposal, outcomes, tasks and deltas now describe only the delivered-input seam. Baseline remains `81359027def9a68f53f029bd0a21228b1b4b3802`.

Observed path: `presenter.cpp:63–79` → policy/scaling/debug-shortcut gates in `main.cpp:438–464` → browser send calls in `cef_client.h:234–263`. Only move/left clicks and key/character messages are forwarded. `HostRenderer::OnContextCreated` in `host_info.cpp` already installs native context machinery before app scripts. `recorded_input_authority.h` supplies exact browser/frame/route/generation policy but has no production assignment. Runtime `index.ts:321` applies Pause through `installFramePause`; panel `HostRunner.setPaused` currently accepts a native-channel echo rather than document application. `raw-hand-publications.ts` demonstrates passive owner-scoped bounded observation, but stays hand-specific and unchanged.

## Goals / Non-Goals

**Goals:** an authenticated read-only observation source for actual managed Desktop document delivery; complete supported absolute mouse/key/text provenance; a trustworthy applied-control frontier; finite transient memory and an idle live producer usable by later capture.

**Non-Goals:** recording/journals/checkpoints/Max/recovery, changes to `hands-capture.mjs` or recorder eligibility, playback/injection gates, browser-platform capture, cross-source clip ordering, controller/head input, app-state rewind, OS hooks/SendInput/window activation, global clipboard reads, field-value snapshots, new visible UI or field-specific capture policy. Existing hand acquisition and Hands Pause remain independent.

## Decisions

### 1. Native document authority and private observation path

Panel launch provisions a fresh run epoch and private observer bootstrap only for explicitly managed Desktop runs. Reuse the native `DocumentAuthority` identity/route policy, but wire a **capture-only** grant and lifecycle; do not instantiate a replay target or expose registration/injection to plugins. Validate actual browser/main-frame/context identities from native callbacks, exact root/approved-child route and enabled-kind policy. New document/child grants get new epochs; none inherits an observer. Packages, ordinary browsers, foreign frames/routes, renderer replacement and stale contexts have no authority. Missing runtime/control participation is an unavailable producer, not a running-flag fallback.

Install a native-owned observer closure before page scripts, with its publisher passed privately rather than exposed as a callable page-global event-submission API. Capture original event accessors/listener functions at installation; validate native event trust and current context again on publication. Plain `dispatchEvent`, forged event-like objects, hand-generated DOM pointers and replay/cleanup events cannot masquerade as physical source input. Renderer→browser messages carry private context binding and sequence; browser checks real sender/frame, current URL/grant and generation before accepting bounded payloads. Authenticate a separate local native→panel observation lane using the existing bootstrap/socket patterns, never a public HTTP producer endpoint or clip credential. No secret goes in descriptors, URLs intended for apps, logs or files.

Definition of delivered: a browser-generated trusted event reaches the admitted document's dispatch boundary, or the browser delivers its resulting edit/composition notification. It does **not** mean every arbitrary app listener acted, a render occurred, or app state is replayable. Register observation at the early window/document dispatch boundary, so later listener cancellation does not erase the fact of delivery; distinguish cancelled editing intent from a resulting edit. No polling of downstream interactor state and no interpretation of browser send success as document receipt.

### 2. Complete supported forwarding without global input capture

Extend `presenter.h/.cpp`, main policy forwarding and `HostClient` together for absolute move; left/right/middle/extra buttons; vertical/horizontal wheel and modifiers; window focus/capture-loss boundaries; keyboard location/repeat/modifiers and app-scoped character/IME composition delivery. Preserve the existing window→page coordinate mapping, viewport size/scale and mapping generation. Native message handling remains on this app window only; do not install global hooks, poll OS-wide held input or activate/focus another window. Any native capture is scoped to the current app's existing drag semantics, never taken by the recorder. Filter shell/debug shortcuts and disabled kinds before app forwarding. No producer records outside-app input merely because a captured drag is still generating native messages after focus loss.

Pointer data comes from actual admitted document events, with pointer ID, button/buttons, wheel values/units, normalized coordinates plus original viewport/scale/generation. Focus and lost-capture/cancel are explicit boundaries, not ordinary up/click events and not recording Pause. Unsupported relative/pointer-lock state changes availability explicitly. DOM pointer-lock and capture changes retire/mark the affected mode rather than guessing absolute movement. The seam does not cancel application behavior merely to make recording convenient.

### 3. Physical keys versus resulting typing

Observe trusted keydown/up, beforeinput/input, composition start/update/end and relevant focus/cancel boundaries. Preserve physical code, logical key, location, repeat and modifiers independently of text. Bound transaction IDs/sequences and associate key/default, character, composition and resulting edit evidence, including delivered `insertFromPaste`; never read clipboard contents independently or snapshot the field value. Native IME forwarding feeds browser composition APIs; only the resulting document observations are published.

Beforeinput is intent, not proof of insertion: later preventDefault/cancel or lack of a resulting edit cannot be relabelled committed text. App-created untrusted edit events or script-only field mutations are not browser-delivered physical input; report unsupported/unknown coverage rather than sampling values. A transaction carries one authoritative native-default or committed-edit route, so the later playback owner can avoid both key defaults and a duplicate text insertion. This slice implements no text replay and does not claim that generic DOM event dispatch can type. Keep the seam evidence schema separate from v3 file and normalized replay codecs; mapping those formats belongs to later owners.

All delivered typing is observed as-is, with no field classification, text substitution or exclusion. Do not inspect field type, security attributes or identifying DOM snapshots. Any later field-specific policy is out of this delivery.

### 4. Applied Pause/Resume and serialized frontiers

Replace managed Desktop capture's reliance on the unscoped Pause echo with an ordered core control message binding run epoch, document epoch, command ID, revision and requested state. At intent, synchronously publish `pauseKnown:false` and a host-monotonic half-open frontier **before** sending control. Retain the prior verified state separately. The actual runtime applies the existing frame-pause hook outside render ticks, then acknowledges the exact control with applied state, document boundary time and delivered-source sequence watermark. A native send, channel echo, HTTP reply or cached descriptor never restores known state.

Serialize event observation and control application on the document event loop. Carry the observer's sequence and clock evidence in the receipt, so the panel can distinguish pre-frontier delivery, paused delivery and confirmed post-Resume delivery even if messages arrive late. Data already at the intent frontier is not before it; publish the exclusive frontier explicitly and never reinterpret an equal-time future observation as verified active input. This seam supplies the evidence only; later capture performs interval trimming and active-time Max.

Both edges stay unverified during lost replies or held reconciliation. Authenticated same-run/document status reads recover an applied command without blind retries; older commands, ACKs and reads cannot confirm a replacement/newer control. A five-second monotonic wall deadline marks observation unavailable/terminal and retires the unverified control grant, not the app process, hardware or a nonexistent take. Native callbacks and controls remain serviced while frames are paused. Confirmed Resume supplies a new verified boundary; no future recorder may backfill the uncertain interval. Legacy nonmanaged Pause behavior remains compatible but cannot qualify as delivered-source evidence.

### 5. Bounded published capture producer, no storage

Proposed additive plugin capability: `deliveredAppInputV1`, available only in the selected enabled extension's Node context, with browser-safe public data/types and surface-inventory tests. Producer registration stays core-only. Methods follow the raw-hand pattern: `sources()`, `subscribeSources(listener)`, `observe({sourceId,sourceEpoch,documentEpoch}, {signal?})` returning `{startAfterSequence, read(), close()}`. Each handle permits one pending read, owns immutable copies, and closes on owner/run/document retirement. Listing/subscription starts no app, device or capture; observing allocates only bounded transient memory and does not acquire capture/playback activity.

Source descriptors include target/run/document/surface identity, enabled kinds, supported modes, registration/focus/control availability, initial known/unknown state, source epoch, current source/delivery sequences, clock mapping/uncertainty and bounds. An idle registered producer is available without a recent event; no hand freshness timeout. Presence lives in state and, when later consumed by UI, accessibility descriptions only; there is no visible per-kind surface here. Recorder digital Record remains unavailable until the next slice binds this capability.

Publication envelopes preserve source per-kind sequence, one document delivery ordinal for ties, original document event time, native host observation/publication time and panel arrival time where known. Use the existing host QPC clock and explicit bounded document→host→panel mapping with uncertainty; arrival alone is not delivery time. Clock jumps, missing source sequence, unsupported target/mode or unverified control emit classified gap/terminal evidence, never silently renumber/drop. Preserve original domain/stage rather than claim physical simultaneity or cross-source clip order.

Proposed hard bounds at each native/renderer/broker hop: 64 queued data records and 1 MiB per current producer, 4 MiB aggregate broker payload, 8 observation handles, 32 descriptors, 256 digital state items, 128 KiB keyboard envelope, 64 KiB UTF-8 text and 16 KiB mouse envelope. Validate structure and encoded size before copy; no oversized allocation then truncation. One reserved control/terminal latch bypasses movement/text backlog; no event coalescing that can lose down/up/text. Producer overflow terminates that source; a slow subscriber terminates that handle with last-accepted/first-missing sequence. No spill-to-disk, unbounded replay cache, payload logging or automatic reconnect across epochs. Pin measured peak memory and callback-cost fixtures before advertising support; reduce limits if needed, never raise these ceilings silently.

### 6. Privacy

Keep the one-line documentation warning: clips may contain what was typed. This seam carries all delivered typing transiently, without field classification or filtering; it persists none, uploads none, logs no payload and ships no input data in packages/exports. Fixtures use synthetic text only.

## Validation and native coverage boundary

Native host changes are required. No functional requirement needs a hand tracker, special display, physical keyboard or mouse to be tested synthetically. Existing `native/mesh-admission-tests/cef_main.cpp` already demonstrates real windowless, GPU-disabled browser tests with `SetAsWindowless(nullptr)`; add a focused delivered-input executable using the same isolation pattern, **not** a production test endpoint. Build the actual host too; a skipped host build is not evidence.

| Layer | Planned synthetic proof | Explicit limit |
| --- | --- | --- |
| Native pure policy/translator | Actual authority/sequence/bound validators; hidden fixture-owned window messages for coordinates/buttons/wheel/focus/capture/IME translation; stale grants and overflow | Does not exercise physical drivers, real desktop foreground changes or IME candidate UI |
| Real off-screen browser | Native key/button/wheel and composition APIs drive trusted document events; assert actual synthetic field edits, beforeinput prevented versus input committed, composition/cancel, event trust, capture loss and document retirement | No SendInput, OS hook, pointer warp, window activation or real user typing |
| Text/paste classification | Trusted real-browser editing/composition fixtures plus injected test-only synthetic paste-notification traces verify transaction routing/classification without reading or overwriting the user's clipboard | Synthetic paste traces are not proof of the OS clipboard shortcut; physical layout/IME/paste acceptance remains unverified |
| Runtime and authenticated panel lifecycle | Real apply-hook ACK; lost Pause and Resume results, held reads, stale run/document/command/revision, five-second deadline, paused frame loop and before/equal/after-frontier delivery | Fake process/clock fixtures prove lifecycle only; combine with real browser hook fixture, not fabricated consumer success |
| Producer and API | Idle availability, ordering/ties, immutable copies, independent subscriber overflow, reserved terminal/control capacity, bounded text/state, no private imports or producer grant | No take/writer/recovery/Max or cross-source acceptance claim |

Implementation runs `corepack pnpm check:types`, targeted plugin surface, capture-target, native-origin/literal, runtime frame-pause and new producer/lifecycle/browser tests; native pure and real-browser executable builds/tests; applicable public build/embedded-boundary fixtures. Use isolated task paths, ephemeral ports and cleanup all children before reporting. Do not run the full root suite or touch reserved development ports. If the machine cannot build/run the native fixture (missing toolchain/runtime or interactive desktop restriction), report that as a blocking native validation gap, not an unavoidable device requirement or a synthetic pass. Hardware-specific focus/capture feel, real keyboard layout/dead-key/IME candidate behavior and OS paste delivery remain later explicit acceptance, not falsely certified here.

This revision changes planning files only. Local validation now is pinned OpenSpec/body, whitespace and name checks; no native/browsing process is started to publish the plan.

## Risks / Trade-offs

- [Observer spoofing or wrong document] → early native-owned private closure, original trusted event accessors, actual sender/frame checks, fresh grants and no page submission API.
- [Key intent mistaken for typing] → correlate resulting browser edits/composition separately; refused/unrepresentable coverage is explicit.
- [Pause echo mistaken for consumer state] → actual apply-hook ACK and exact run/document/command/frontier evidence under a wall deadline.
- [Movement/large text starves controls] → finite hop and aggregate budgets, reserved terminal/control latch and honest loss.
- [Native test skips conceal missing production wiring] → real native build and windowless browser tests are required evidence, reported separately from pure traces.

## Migration Plan

Deliver producer/authority, delivered event coverage, then applied-control integration in the three outcomes below after revised plan approval. Document each public addition and its own tests as it lands. No storage migration or recorder UI/code change. Older hosts/runtimes without this protocol remain truthfully unavailable; rollback removes producer registration without changing apps' files, settings or hand acquisition. Mouse/keyboard clip capture is a subsequent task after this seam merges, not an unfinished outcome here.
