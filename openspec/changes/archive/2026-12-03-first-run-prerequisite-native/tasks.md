# Tasks

These five groups match the draft PR's Implementation outcomes in order. Plan approval and implementation authorization received; boxes track delivered code and focused native checks.

## 1. Declared native tools run through a bounded host-owned capability transport

- [x] 1.1 Add strict native frozen-declaration/tool/resource validation and the CEF-free operation harness; shared neutral transcripts must match foundation acceptance/rejection, and changed/missing tools, unsafe operands and unsupported versions must fail before execution.
- [x] 1.2 Implement explicit suspended tool launch, current-user restricted/AppContainer authority, inherited-handle allowlisting and kill-on-close tree ownership; real fixture probes must deny ambient user files/network, shell/executable discovery, live-store writes and unapproved handles without changing authoring processes.
- [x] 1.3 Add readonly archive/store capability mapping and brokered candidate/temp creation with pre-write byte/count accounting; fixture probes must reject token replay, traversal, sparse/preallocation escape, oversized archives, excess scratch/store bytes and arithmetic overflow before publication.
- [x] 1.4 Enforce tree memory, fixed wall time, finite framed IPC/transcripts/diagnostics and exactly one terminal result; native fixtures must cover memory/output floods, hanging progress, malformed frames, duplicate results, abrupt EOF, cancellation and app death with no surviving descendants.
- [x] 1.5 Document native framing, grant ownership, brokered output and unsupported-containment refusal in docs/user-prerequisites.md; a neutral adapter fixture must demonstrate the contract without interpreting a legacy CLI exit as availability or requiring ambient build tools.

## 2. Shared per-user stores are exactly checked and recoverable across concurrent apps

- [x] 2.1 Resolve the runtime user's known-folder child and serialize by current-user canonical destination across app IDs/sessions; native tests must cover missing/inaccessible folder, canonical name collisions, incompatible claims, cancellable lock waits and recheck after lock acquisition using only compiled test-root injection.
- [x] 2.2 Capture bounded handle-anchored immutable store snapshots and reconcile domain/schema evidence with exact membership/counts/sizes/hashes; native tests must reject changed/extra files, incomplete stores, hardlinks, reparse ancestors, case collisions and replacement races while accepting a complete neutral store.
- [x] 2.3 Implement owned sibling scratch/journal/next/previous transactions and same-volume publication of only freshly checked candidates; tests must keep metadata outside the exact store, preserve valid old bytes on failure and refuse unknown ownership/links without destructive cleanup.
- [x] 2.4 Add kill-point recovery before/after each durable record and rename; native subprocess tests must recover a complete valid next generation despite corrupt previous data, restore a valid previous generation when next is incomplete, and permit fresh repair when neither validates without manual deletion. Check and Install retry must also recover a complete-size abandoned runtime capsule plus metadata/directory entries without relaxing exact-store counts or link protections.
- [x] 2.5 Wire concurrent native fixture installers and checked consumer snapshots; two real processes must serialize conversion/publication and reuse a newly available store, while a second app independently rechecks it without another archive choice or stale availability flag.
- [x] 2.6 Document exact-root, compatibility, snapshot-consumption, locking and crash-recovery guarantees and their process-crash boundary; verify examples and fixture results do not record user input/data digests in portable metadata or reports.

## 3. The unchanged shared dialog has a trusted native picker and local transport

- [x] 3.1 Add a dedicated local CEF dialog resource host and browser/frame/epoch-bound packaged bridge; native browser probes must reject app/foreign frames, stale sessions, navigation, popups and remote subresources without exposing installer methods through ordinary host info.
- [x] 3.2 Implement owned asynchronous Windows file picking and pinned bounded readonly file tokens; native tests cover declared-type-only filter text, Downloads/Document defaults on first/repeated opens, cancellation retaining prior selection, unsafe/oversized replacements and token revocation, with no HTTP upload, raw path or general filesystem API exposed to app content.
- [x] 3.3 Connect native progress/install/cancel/hide to the existing packaged adapter and renderer, preserving theme/fonts, styles, icons, Copy and normal actions; browser checks must cover initial/error/running/Done, whole-file-row hiding, Cancel/X/Escape responsiveness and exact template/style/geometry regression pins.
- [x] 3.4 Keep all native view-facing errors/details neutral and bounded and notices as plain files; visible-text tests must find no build-tool branding or licence/notice prompts, and focused panel setup/upload/refresh/reinstall tests must remain unchanged.
- [x] 3.5 Document trusted bridge lifetime and native token/scratch ownership; teardown tests must revoke bridge listeners while hidden bounded work remains host-owned rather than owned by detached DOM.

## 4. Optional prerequisite startup never blocks app or skeleton interaction

- [x] 4.1 Add the asynchronous lifecycle and narrow host/PackagedMesh hooks so startup, checking, lock waits and recovery do not gate browser/provider/skeleton startup; deterministic and real fixture checks must observe continued skeleton frames while checks/conversion are delayed.
- [x] 4.2 Gate optional processor preparation/attachment on a fresh compatible snapshot and current unsuppressed consumer epoch; tests must cover valid-store no-prompt startup, visible install completion, stop/restart/replacement races and stale callbacks without changing existing verification/preparation budgets.
- [x] 4.3 Implement one-dialog-per-launch, Cancel tree cleanup and X/Escape hide-without-cancel suppression; tests must cover same-dialog retry, no current-launch attachment after dismissal, next-unprovisioned-start prompting and silent later reuse after hidden completion.
- [x] 4.4 Own app-exit/crash cleanup independently of dialog lifetime; native tests must leave no active children or unowned scratch and must recover publication on restart without affecting provider acquisition or another app's store transaction.
- [x] 4.5 Document lifecycle transitions and additive compatibility; focused absent-declaration, no-Hand, disabled-mesh, authoring and both-Embed metadata regressions must preserve existing behavior and the current local-only published-content admission boundary.

## 5. Neutral native fixtures preserve fail-closed delivery and legacy compatibility

- [x] 5.1 Compose the real runner/store/dialog/lifecycle with one neutral fixture plugin and checked local bundle; integration cases must exercise missing, valid, invalid, incompatible, cancelled, closed, interrupted, tampered, second-app and concurrent-app behavior without private assets or a real user's store.
- [x] 5.2 Add the fixture targets and minimal native CI harness invocation, coordinating additive native/host/CMakeLists.txt entries with the parallel build task; focused configuration checks must leave its compiler/cache recipe and target-path settings admission untouched.
- [x] 5.3 Retain unsupported production host/target refusal and document part-three artifact enrollment, authenticated published-page admission and Desktop/station acceptance; negative package tests must reject forged capability metadata and ordinary package/authoring fixtures must remain unchanged.
- [x] 5.4 Exercise the targeted native host/prerequisite, shared-view and affected package regression commands, then submit existing CI on the exact pushed implementation ref for full control-panel/Desktop and native host coverage; record pending/skipped results honestly, stop owned processes and report immediately without waiting for CI.

## Workflow follow-up

- Publish this complete plan as a draft PR, report its link and stop for approval; do not implement, mark ready or merge during planning.
- Part 3 separately completes authenticated owning-top-frame/origin mesh admission for web-published content, reviewed production artifact enrollment and actual Desktop/station target integration/installation acceptance. Embed remains unrelated to prerequisite identity or setup behavior.
- Complete neutral packaged host identity is a producer dependency outside this runtime task; do not waive branding/path gates, rename branded binaries or edit the parallel build/cache/config-admission work to simulate supported delivery.
- Plugin owners separately implement the native generic protocol and exact domain checks. Actual authorized archive conversion, different-account isolation, read-only relocation and station/hardware operation require separate measured acceptance; neutral fixtures cannot certify them.
