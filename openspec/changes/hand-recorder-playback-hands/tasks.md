# Tasks

Plan only. No implementation is authorized. Groups map one-to-one, in order, to the draft PR's Implementation outcomes. Stable contract: `design.md`, SHARED CONTRACT revision 2. Product merge order is pieces 1 + 2 → 3 → 4 (this change) → 5; PR 175 precedes them. Acceptance commands below are prospective; no new test is claimed to exist yet.

## 1. Published neutral capability and source ownership

- [ ] 1.1 Consume the actually merged extension-host, library/activity and raw source identities from pieces 1–3; document their bindings to revision 2 without duplicating core internals, checked by published import-boundary tests.
- [ ] 1.2 Publish capability version 1 types/validators, target discovery, classified reasons and owner-scoped broker through the plugin API/context; update the additive package/surface inventory and browser dependency checks in `packages/plugin-api/test/recorded-hand-input.test.ts` and `surface.test.ts`.
- [ ] 1.3 Implement adoption versus consumer ACK, exclusive home/target lease, bounded state subscription and command reconciliation; fake-target tests in `packages/control-panel/test/recorded-hand-input.test.ts` cover false/delayed/retired ACKs, concurrent clients and passive missing capability.
- [ ] 1.4 Implement ordered one-frame credit, complete immutable frame validation, 2-MiB bound, exact duplicate receipts and control bypass; the same focused broker/API tests assert 255 hands, empty frames, sequence gaps, byte limits and retirement without coalescing.
- [ ] 1.5 Publish the neutral capability usage/reference documentation through the plugin API documentation, including identities, ACK meanings, limits and adapter-only negotiation; check examples import only public entries and do not claim a target adapter exists yet.
- [ ] 1.6 Publish C9's shared `recordedHandInputConformanceV1` trace/oracle bundle and `createRecordedHandInputConformanceHarness` test-only clock/consumer driver through runtime/testing and plugin-api/testing, pin test-only exports and check the same immutable contact case is available to both adapters without production exposure.

## 2. Shared input gate, replay clock and source reset

- [ ] 2.1 Add a neutral source gate and injected dual-clock input coordinator through a published runtime seam, keeping default realtime behavior unchanged; `packages/runtime/test/recorded-hand-source.test.ts` compares original live and admitted fixture output with identical relative times/current profiles.
- [ ] 2.2 Route capture mapping, sample/support/loss ages, correction and mesh pose association through the input clock, retaining wall deadlines/CPU allowances; the new runtime test covers historical clocks, equal captures, empty frames, real gaps, 60-second Pause, Buffering, no catch-up drops and Out inside a gap.
- [ ] 2.3 Implement timeline reset, bounded causal warm-up, suppression of public historical gesture/interaction/pointer events and neutral-start barrier; fixture traces cover seek/range during pinch/drag, paused seeking, warm-up limits and no future fitting. Extend re-arming to C7's shared contact rule using C9's same fixture for adopt/seek/range/return into volume overlap with open fingers and touching/penetrating/modal poke, rejecting warm-up/repeated/missing evidence before visible exit/retraction and eligible later re-entry.
- [ ] 2.4 Implement common no-click source resets preserving current profile/correction/mesh selection and failure policy; focused runtime and `hand-correction-ingress.test.ts` checks cover Off, pre-filter, owns-smoothing, reused IDs, geometry versus appearance and transform once.
- [ ] 2.5 Fence mesh topology/held fits/pending results across source/timeline changes, retaining dual-clock response safety and optional failure independence; the new source test plus `hand-mesh-page.test.ts` rejects late results during seek/Pause and compares final sampled mesh input.
- [ ] 2.6 Document runtime input versus wall-clock responsibilities, seek approximation and source-reset behavior in Hands/correction/mesh documentation; match each semantic example against the deterministic runtime fixtures.

## 3. Running Hands adapter with retained live acquisition

- [ ] 3.1 Bind the authenticated owning Hands service/page/consumer to the shared broker and publish eligibility only after support ACK; `packages/control-panel/test/hands-recorded-input.test.ts` covers idle page, wrong owner, missing SDK and managed-app ownership without a second preview target.
- [ ] 3.2 Apply source adoption and ordered frames before existing Hands ingress without invoking legacy replay mode, changing the profile or moving the view; service/view fixture checks assert current correction/filter/mesh, interaction object, scene and camera remain authoritative. Run C9's same contact oracle through the test-only clock/actual consumer-driving seam, with no adapter-private re-arm helper.
- [ ] 3.3 Keep the provider socket, heartbeat, clock pings and bounded live drain/ACK during recorded ownership, separating live source health from replay freshness; the new Hands test proves one acquisition lease/process, zero muted ingress/mesh observations and no false ten-second viewport timeout.
- [ ] 3.4 Connect existing Pause to acknowledged replay control using a control pump independent of paused rendering; focused Hands fixtures cover adopted-already-paused, pending credit, seek during Pause, preserved Pause on Stop and command deadlines.
- [ ] 3.5 Implement idempotent Stop/Out/failure/disposal fallback, release watermarks and fresh-only live return; the Hands test covers pending/pre-watermark/stale live packets, absent live frames, post-Resume freshness and late retired messages without device restart.
- [ ] 3.6 Update `docs/hands.md` and `docs/hand-provider-sessions.md` for current-target v2 input versus retained frozen-profile replay, unavailable target guidance and the separate physical-device checklist; check existing session/legacy tests remain scoped and unchanged in intent.

## 4. Embedded recorder reader and single drawer transport

- [ ] 4.1 Add bounded streaming v2 preflight, pinned content/metadata identity, sparse seek index and two-frame read-ahead in the embedded recorder; `test/playback.test.mjs` in its prepared explicit embedded test workspace covers full 255-hand records, malformed tails, unsafe clocks, partial/read failures, range validity and revision/content conflicts.
- [ ] 4.2 Implement plugin pacing against acknowledged position/credit, warm-up iteration and range/position commands via only the published API/context; plugin fixtures cover ordered equal-time/native/empty observations, capture/playback conflict, cancellation and unavailable managed targets.
- [ ] 4.3 Wire the existing global Play/Stop/position/In/Out strip to acknowledged state, selection-release ordering and classified guidance without adding a player/layers or viewport control; `packages/control-panel/test/hands-recorded-input-browser.test.ts` covers pending/playing/paused/buffering/end/failure and single selection.
- [ ] 4.4 Add fixture-only end-to-end coverage using an isolated integration home, explicit inert running Hands session and embedded plugin; the new browser test checks current-profile transform once, Pause/seek/range/Stop/Out, fresh realtime return, light/dark/narrow layout and unchanged camera/target lifecycle.
- [ ] 4.5 Document the recorder's new transport, exact limitations and hardware acceptance status in its public usage docs; keep motion local and package/source snapshots free of recordings, verified by targeted plugin fixture assertions and no raw-pose logging.

## Acceptance limits

- Physical tracker ownership/driver release, real publication clocks, optional processor latency, mesh quality and gesture feel require the person-run checklist in `design.md`. Fixture success is not hardware evidence; record unrun device checks explicitly rather than blocking code-completion ticks on unavailable hardware.
- Managed app admission/host transport, old-app rebuild guidance activation and run/document/child fences belong to piece 5. This change keeps that target unavailable and does not unlock presets.
- No loop, speed selection, legacy migration, profile application, camera acquisition or additional UI surface is included.
