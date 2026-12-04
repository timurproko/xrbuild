# Design

## Context

See proposal.md for motivation and the archived foundation, native-runtime, native-help and shared-row changes for existing contracts. The initial inspected base was `a8ea126`; implementation now consumes merged published-page admission from main at `7a46f71`.

Observed gaps:

- `packaged-setup.js` already sets `canCancel: false`; the approved renderer keeps Install disabled in the file row, moves focus to X and hides the entire row on Done. No visual change is needed.
- `prerequisite_lifecycle.cpp::hide` suppresses attachment but does not signal cancellation. Existing documentation/tests deliberately describe hidden conversion continuing. The owner's new close policy supersedes that behavior only for packaged native ownership.
- `prerequisite-support.ts` checks exact sidecar/binary/resource consistency but its audited native registry is empty. `assertPrerequisiteTarget` requires a built-tree target and reconstruction adapter; Desktop does not yet advertise that support.
- Mesh resolution already freezes the declared tools, operands and resources. Staging and hosted artifact reconciliation already bind host-relative mesh/view/supervisor paths. Native export is refused before resolution completes.
- `source-staging.ts` remaps runtime to `native/`, keeps root `config.json` and emits standalone launchers, but carries vendor/target-machine proofs only. `delivery-gates.ts` rejects package resource authority in source mode. `source-export.ts` publishes a ZIP after staging/fingerprint checks, without final extracted-member reconciliation.
- The native runtime already provides contained broker IPC, exact snapshots, journaled recovery, native picker defaults/filter, immutable external help and private processor acknowledgement. Those mechanisms are reused, not replaced by a legacy CLI wrapper.
- PR 122 owns published-page admission and several native host/mesh integration files. It is now merged; the owner explicitly released its native files for this integration.

## Goals / Non-Goals

**Goals:** complete production delivery authority and destination mapping around the existing runtime; prove actual emitted artifacts launch the common dialog and activate only checked optional data; keep app/skeleton startup independent of provisioning.

**Non-goals:** private adapter implementation, importing private text/source, changing the approved dialog or CSS, altering CPU policy/provider leases/budgets, replacing published-page authentication, inventing licence UI, hardware/installer certification or claiming different-user isolation from a single-user fixture. A station-contract package is not a measured private Station installation.

## Decisions

### 1. Close cancels native ownership without changing the shared view

Leave the template, CSS, typography, spacing and action nodes unchanged. Keep renderer X/Escape as `hide({running,done})`, not `cancel()`, so panel author jobs retain their current independent lifetime and Cancel button. For pending setup at the packaged native boundary, route corner X, Escape, OS window close and owning app exit through one idempotent retirement path: suppress current-epoch attachment, revoke selected-file authority, signal queued/active work cancellation and drain/terminate the owned process tree within the existing finite allowance. Do not join conversion on the UI thread.

Reuse store transactions and the runner's cooperative-cancel/kill fallback. If close races a completed publication, retain any fully validated published generation and recover recognized journal state on the next launch; do not roll back a sound store solely because the view disappeared. Late completion cannot attach mesh after dismissal. A closed unprovisioned app may ask on its next start; successful compatible provisioning is once per machine user, shared across app IDs, not once per app. No permanent opt-out or persisted availability bit is introduced.

Visible success remains eligible for same-launch activation after a fresh published-store check and the processor's exact snapshot acknowledgement. Closing host-confirmed Done revokes the completed view's authority but preserves validated data and same-launch eligibility, including while its consumer is still preparing; an already acknowledged consumer continues. A renderer Done flag without native validated completion cannot bypass pending cancellation or grant eligibility. That is the intended no-restart path. If an actual supported consumer cannot do this, report the limitation explicitly rather than calling a UI Done result feature activation.

Rejected: changing shared hide into Cancel, adding Skip or another dialog, continuing hidden conversion, synchronous teardown on the app thread, or recording a success/dismissal flag instead of checking store bytes.

### Owner-approved full-client plain host surface

The owner's screenshot was the test app titled Surface fixture. Its blue synthetic fingers came from that app's explicit simulated provider and runtime rendering, not the prerequisite document. The actual defect was the native host's fixed 960 by 640 popup, which left the larger application's content exposed around its edges. The bootstrap contains no canvas, scene or input acquisition.

The owner explicitly approved an opaque full-client backdrop while retaining the card's approved look. Host the same shared view as an Alloy child browser covering the owner's complete client rectangle. Resize it synchronously from the owner's native resize notification, including restore/maximise; child coordinates also track owner movement. Only the package bootstrap overrides the standard backdrop to the existing page background token. Do not edit the shared renderer/card styles, invent a colour, pause the app, change the selected provider or restart acquisition. Closing the child reveals the continuously running app.

Real-package tests compare native child/client bounds at several sizes and after maximise, sample actual screenshot pixels outside the card in both themes against the page token, assert centring and prove skeleton counters keep advancing beneath the cover. The fixture's selected simulated provider remains explicit test data; first-run never starts any source on its own. The app is now an empty standard-background data receiver using the host channel and mesh client, not createApp, a renderer, scene or canvas. It never draws a synthetic arm, hand or mesh. Received frames and acknowledged buffers provide the nonblocking/activation assertions.

Every first-run GUI command runs through a test-only inactive Windows desktop launcher, never SwitchDesktop. It has no working-desktop/taskbar/focus interaction. A kill-on-close job owns the complete command tree and reaps abandoned descendants on success, failure and interrupted startup. Fixtures verify their actual desktop, not merely an environment label, and fail before opening windows if isolation is absent. A visible preview needs explicit permission.

### 2. Reviewed producer authority, not a capable-looking sidecar

Use the existing host build producer and portable validation. Add a narrowly reviewed prerequisite producer identity binding the audited runtime implementation/build recipe and protocol revision to the exact emitted host/supervisor hashes and exact unchanged resource bundle. Keep authority resolver-owned and non-serializable. A sidecar is its consistency projection, never independent authority. Validate the managed build's current source/recipe/dependency identity and immutable output against that reviewed producer before minting the capability; prebuilt releases require an explicitly enrolled exact artifact set. Do not authorize an arbitrary local directory merely because it has a build receipt or matching JSON.

This extends the empty registry into reviewed producer/artifact enrollment rather than auto-populating a list from whatever a build returns. Store input/recipe pins in core reviewable metadata; source/recipe/resource drift requires deliberate review, not a runtime environment switch or plugin flag. Refuse missing/forged/stale metadata, output replacement and unrecognized producers. No host is executed to ask whether it is capable. Include the supervisor and any transitive native execution dependencies in ordinary closure verification.

Review package-visible window titles, executable resources and normalized diagnostics. Deliver neutral bytes from the producer where needed; never patch strings in built binaries or relax scanners. Full source-export neutrality remains an independent requirement even when package host/ABI exceptions exist. Narrow native producer changes must not create a parallel build/cache recipe.

Rejected: deleting capability checks, trusting a plugin assertion, approving a fake fixture host, blanket path waivers, or treating low-level native fixture coverage as real production enrollment.

### 3. Common local closure and target contract in both Embed modes

Opt the Desktop target into prerequisite version one only after its real build path preserves the whole closure and streams final ZIP readback. For station-style targets, use the existing `needs.built`, prerequisite capability and registered final-container reconstruction contract. Exercise an actual neutral station-style format target through resolve, stage, verify, target and extraction; preserve the same host-root-relative paths, config bytes, resource hashes and tool operands. Targets with source needs or missing reconstruction remain refused until independently supported.

Embed changes only app content/configuration: local tools, hand module, supervisor and prerequisite resources have the same hashes in both values. Online mesh execution depends exclusively on the published-page admission owner. Consume its landed main revision and tests; no wildcard origin, alternate token path, application-page installer bridge or duplicate gateway policy belongs here. While it has not landed or cannot admit the declared page, keep online execution fail-closed and leave the corresponding completion/acceptance open.

A public core contract cannot modify a private station installer. Publish precise adoption/update guidance for that owner and distinguish neutral station-format acceptance from real installation/hardware acceptance. Do not claim a private target works because it copied a capability field.

### Deferred follow-up: native export uses a complete destination proof and final readback

Not implemented or claimed in this PR. Keep export's blanket prerequisite refusal with clear neutral-host/provenance guidance. A separate future change may replace it only after a dedicated checked mapping covers the entire native closure. Map shared resources to exactly `native/prerequisites/`, tools to `native/hand-mesh/`, supervisor next to the installed host, and freeze the correct launcher/config relationship. Bind proof to the fresh staged root, profile, exact source-derived resource hashes/marker occurrence inventory, all installed paths, tool launch operands, mesh manifest, host config and launcher bytes. An existing package proof is not transferable authority for this destination.

Carry non-serializable proof from resolver through source materialization and source leak checks. Admit only the audited non-visible shared-view identifiers at these destinations. Do not exempt native binary branding, app source, plugin copies, author paths, credentials, unsafe entries or extra marker occurrences. Missing any resource/tool/config/launcher mapping refuses the export, rather than silently dropping the prerequisite or falling back to browser-only operation.

Extend the source ZIP target to reconstruct streamed member inventory from the actual quarantined ZIP and compare complete destinations/hashes before exclusive publication of those same bytes. This includes launchers, configuration, all native dependencies and resources, not just the app tree. Re-extract the resulting artifact independently in tests, rebuild app source with frozen dependencies, and launch the relocated included native runtime. Keep ordinary source exports and browser-only export behavior unchanged.

If existing native artifacts retain prohibited branding, provide genuinely neutral source-built artifacts through the audited producer or keep export refused with a specific reason. Renaming binaries and carrying package host exceptions into source mode are not alternatives.

### 5. Real emitted-package fixture and safely isolated runtime evidence

Build a neutral plugin implementing the actual brokered check/install protocol and processor acknowledgement, with synthetic archive/data only. Produce real Desktop ZIPs and a neutral station-style container using the same production resolver/admission path, not handcrafted runtime folders or a fake capable executable. Verify and extract them before launching the included host with the included config. Build two distinct app identities sharing one compatible store.

A production host must not gain a store-root environment override or test opener command. Use an isolated test user/profile where available, or a compiled test-only harness that launches the exact production package/runtime while injecting only OS-boundary fixture services. Any instrumented host must have its own explicit reviewed fixture artifact identity and must not substitute for production artifact admission. The acceptance record must separate production-host launch/activation from test-only injected help observations; ordinary production builds compile out injection. Never touch the person's real store, modify another task's checkout, or package user/archive/store hashes as provenance.

Acceptance matrix:

| Emitted artifact scenario | Required observation |
| --- | --- |
| First launch, missing store | Exactly one common optional dialog; app interaction and skeleton frames continue during delayed check/install |
| Native picker | Declared-only descriptive ZIP filter; Downloads on each open, Documents only when Downloads is unavailable; path-free dialog token |
| Valid local file | Actual contained conversion, exact publication/recheck, Done hides whole file row and processor acknowledges matching bytes before same-launch feature-data activation, without drawing a hand or mesh |
| Done closed | Host-confirmed completion preserves data and lets the same launch activate/continue only after exact consumer acknowledgement; renderer Done alone cannot bypass cancellation |
| Restart | Same extracted package freshly checks store and shows no dialog |
| Second app | Different app identity independently reuses the same compatible user store without choosing a file |
| X, Escape, OS close, quit | Bounded cancellation/no surviving owned descendants, no stale attachment; next launch recovers or offers repair |
| Crash/publication race | Recognized next/previous journal recovery remains automatic and no partly checked store becomes available |
| Tampered store | Hash/domain rejection leaves skeleton running; reinstall repairs and feature activation requires a new acknowledged check |
| Declared help | Actual shared-link activation reaches the immutable declared URL through the injected OS opener; forged targets/foreign frames open nothing |
| Both Embed modes and station format | Same local prerequisite closure/dialog; online admission only through the separately landed authenticated host path |

Retain absent-declaration, no Hand, mesh disabled/None, CPU refusal and panel long-install Cancel regressions. Use existing browser geometry/pin checks to guard both themes and narrow/wide layouts; do not update style pins to hide drift. Store proof pictures/logs/disposable installs outside the worktree in the assigned crew task folder. Reap every task-owned host, converter, browser and server before reporting.

### 6. Scope ownership and validation

Expected edits are focused prerequisite runtime modules/tests; prerequisite support/resources/gates and mesh package/staging/artifact contracts; Desktop target; relevant docs and test enrollment. Source staging/archive changes are deferred. Consume merged PR 122's authenticated admission as-is; its native files are now available for prerequisite integration. Keep CI/build registration changes additive rather than duplicating admission or introducing another recipe.

Local validation stays targeted under the shared delivery workflow and the brief's final Rules. After implementation use fresh native builds for prerequisite containment/lifecycle/dialog and host tests, focused prerequisite/Desktop regression files and shared-view browser tests. The full control-panel and desktop-package suites plus fresh native CI lane run through explicit `CI` workflow dispatch on the exact pushed implementation head. Opening a draft does not run those broad lanes; record dispatch/ref/head/run and distinguish pending/skipped from passed. Do not wait for CI before handoff. Plan publication runs only name, spec, whitespace and PR-body checks and stops for approval.

## Risks / Trade-offs

- Producer attestation could become a self-certified bypass -> audited producer inputs plus exact immutable outputs, separate prebuilt enrollment, resolver-only authority and forged/stale/output-change tests.
- Close can race publication -> idempotent cancellation with epoch fencing and existing durable recovery; retain a completed valid store, never delete unknown state.
- Frozen UI may drift through bundling -> leave its sources/styles/pins unchanged wherever possible and compare real computed geometry and exact marker inventory.
- Export proof and neutral-host production are outside this PR -> retain explicit fail-closed refusal and defer original outcome 3 and its tests without weakening any source gate.
- Published-page integration can regress its owner boundary -> use merged admission in both modes and retain its authentication tests; no copied authentication or misleading capability claim.
- Neutral station target or injected fixture could be mistaken for product acceptance -> report exact artifact/runtime identity and unmeasured private installer/device/account boundaries separately.

## Migration Plan

Publish this complete plan as a draft PR and stop. After approval, deliver the three retained Implementation outcomes in order, updating tasks and PR ticks as each lands. Resolve the intentional old hidden-work semantics through this spec delta, not by editing archive history.

No existing user-store migration, deletion or build-time provisioning is introduced. Existing declarations without prerequisites and panel authoring retain current behavior. Plugins opt in separately only after their adapters implement the generic transport and their target artifacts are supported. Rollback removes affected capability enrollment/declarations and leaves valid stores and recovery journals intact; it never restores unchecked availability or weakens a gate to keep a package building.
