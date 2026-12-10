# Tasks

Implementation preconditions: this draft plan is approved and core PR 175 is merged. This change covers capture/library only; the two later playback PRs in design.md are not tracked as implementation work here.

## 1. Published panel extension lifecycle and contribution slots

- [x] 1.1 Publish additive versioned server/browser extension contexts through the merged plugin API and update its pinned surface; verify API-surface, import-boundary and Node-free browser graph tests.
- [x] 1.2 Recognize the contained panel-extension export and activate selected enabled owner factories once per panel/home with scoped routes/events/config; verify missing/disabled/conflicting owner, containment and unsupported-version service tests.
- [x] 1.3 Add the checked plugin browser loader and shared UI helper facade, including the actual Apps name editor and standard confirmation; verify browser activation and unavailable-capability tests without core-source imports.
- [x] 1.4 Add owned immediately-after-Pause contributions on Apps, Hands and shared active-app headers with target-bound status priority; verify placement, accessibility, target replacement and lifecycle-error browser tests.
- [x] 1.5 Add owned console tabs/status-bar openers and toolbar/fixed-strip/body mounts while retaining resize/focus/order persistence; verify contribution registration and existing console browser regressions.
- [x] 1.6 Integrate bounded retirement with service busy/reload/shutdown behavior and document the new public contracts in owner docs; verify disable/reload/late-callback tests and that closing UI leaves backend work alive.

## 2. Embedded recorder settings and real library UI

- [x] 2.1 Add embedded/plugins/hand-recorder with type plugin, contained server/browser declarations and standard integer maxClipDurationSeconds config default 120, bounds 5–600 and step 1; verify catalog discovery and standard Settings persistence/revision/busy tests.
- [x] 2.2 Add plugin-owned readable v2 validation and immutable UUID JSON/revisioned metadata inventory with the server-supplied integration-home root; verify round-trip fields/precision, bounds and integration-home versus projects/model-runtime tests.
- [x] 2.3 Add contained same-origin library read/rename/range/delete operations with checked revisions and active-file guards; verify invalid IDs, path/link refusal, concurrent edits, named deletion/cancel and unrelated-file preservation tests.
- [x] 2.4 Mount Recordings beside existing tabs with its status opener, centered empty note, flat name/range rows and single selection; verify empty/no-selection/selected fixtures and modifier/keyboard selection in light/dark narrow browser tests.
- [x] 2.5 Wire the shared inline name editor and exact Delete recording? confirmation, plus one fixed transport with persisted In/Out and unavailable Play/Stop; verify Enter/Escape/blur/blank rename, confirmation identity and range/scroll-layout browser tests.
- [x] 2.6 Document the new local library, settings and staged playback limitation in plugin/Hands docs; review the real port-5192 empty/library/settings UI and retain proof outside the checkout without starting hardware implicitly.

## 3. Session-bound raw hand publication observation

- [ ] 3.1 Add an opt-in bounded native observation bridge with prompt owned copies, dedicated publication sequence, original fields/clocks and explicit gap/overflow/retirement events; verify callback-lifetime, finite validation and queue-bound native tests.
- [ ] 3.2 Connect app-host publications before channel coalescing to the owned host runner/service capability without changing provider ABI or normal live transport; verify native publication-count/empty/rejection tests and managed-run observation service tests.
- [ ] 3.3 Connect headless worker publications before its newest-slot replacement to the same API capability; verify slow/paused-consumer fidelity, retirement and overflow native/session tests without taking a second lease.
- [ ] 3.4 Publish current eligible target/freshness state through the versioned API and refuse Debug background, Hand-off, unmanaged and stale sources; verify genuine empty-data eligibility, 250-ms freshness and late-old-session service tests.
- [ ] 3.5 Document observation provenance, budgets and compatibility, run only the affected native targets and owner-local tests, and record any device/runtime acceptance gaps without claiming browser mocks certify raw capture.

## 4. Durable bounded capture and live recorder feedback

- [ ] 4.1 Add the plugin streaming recoverable partial writer, atomic validated final publication and metadata creation; verify exact raw values, interrupted-prefix recovery, storage failure, UUID inventory and no false Saved with owner-local writer tests.
- [ ] 4.2 Measure representative and worst-size v2 fixtures against provisional 512-MiB/600000-observation safety ceilings and fixed queue/chunk budgets; verify normal configured two-hand clips are supported and every earlier bound stops with its actual reason.
- [ ] 4.3 Add one home-scoped backend capture lease, per-take pinned duration and monotonic deadline independent of publications/visibility/render Pause; verify concurrent Record, invalid settings, hidden-page, stalled-source and next-take configuration tests.
- [ ] 4.4 Fence and finalize exactly once on Record-toggle finish, deadline, target stop, retirement and extension shutdown; verify raced triggers, late frames and recoverable failure tests while acquisition and unrelated user data remain unchanged.
- [ ] 4.5 Drive the round red/grey/pressed Record icon and plain capitalized Recording/Saving status from real backend state; verify button after Pause, no top-bar timer/dots, source freshness and error-priority browser tests.
- [ ] 4.6 Show the live take's advancing red head/current-max time without In/Out or Play and select the new clip only after durable save; verify capture/saving/new-selection and repeated-stop browser tests against the approved states.
- [ ] 4.7 Finish capture lifecycle/privacy docs and focused integration checks on Hands then an eligible managed Hand app at port 5192; verify JSON under the isolated home's recordings folder, auto-save on maximum and target stop, and explicitly unavailable playback without starting a separate player.

## Workflow follow-up

- Report each delivered outcome as it lands while retaining the existing dev launcher and isolated state; activate server/browser changes through the supported refresh/Restart path.
- Plan a separate Hands recorded-input PR after this one, then a separate managed-app recorded-input PR, with their own OpenSpec changes, capability/ACK/clock/reset tests and approval gates.
- Keep managed-run presets locked; later playback uses the current target's processing and Stop/end returns only to fresh realtime input.
