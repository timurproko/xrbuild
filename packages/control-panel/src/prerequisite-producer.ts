// Enrollment is a reviewed core producer, never an assertion made by a plugin or copied sidecar.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { digest, plainPath } from './package-content.ts';
import { hostPaths, resolvedHostPaths } from './host-artifacts.ts';
import { buildPrerequisiteResources } from './prerequisite-resources.ts';

// Deliberate source/recipe review pin. Do not refresh it at build time.
// Reviewed after neutral-names-export: the host and provider-session loader dropped the legacy xrb plugin pattern,
// exports, page globals, mesh headers, icon query and xrb-app.json; the frozen ABI test fixture exports app_ names.
// Reviewed after panel-scene-cursor (merged with main's packaged hand-mesh progress): plugin ABI 1.2 appends the display
// capability pointer_spans_panel (size-checked read, host info display.pointerSpansPanel, ABI layout assert and host
// test); the host accepts the arrow cursor style; packaged_mesh.cpp reports loading progress. No recipe change.
// Reviewed after packaged-mesh-private-copy: packaged_mesh.cpp runs a hard-linked install from a private verified copy in
// the app data folder (unchanged single-link check on what runs) and logs mesh failures; main.cpp passes that folder and
// the host log. Re-reviewed after its long-path fix: a 16-hex generation key, extended-length host paths, a MAX_PATH check before
// copying and a recorded failed generation. No recipe change.
// Reviewed after packaged-mesh-host-build-fix: packaged_mesh.cpp tells a filesystem cause apart by rethrowing instead of
// dynamic_cast, so app-host compiles without RTTI. Same logged causes. No recipe change.
// Reviewed after packaged-mesh-archive: packaged_mesh.cpp unpacks a mesh runtime packaged as one stored archive
// (`zip-stored-v1`, digest in mesh.json) into the same private verified copy, after a free-space check, and reports the
// unpack on the loading bar; the copy still runs only after the unchanged single-link verification. The CMake test target
// gains the shared archive fixture path. No recipe change.
// Reviewed after the archive review fixes: in archive mode the prerequisite Store reads the runtime files from the
// private copy the mesh run verified (verified_runtime.h), because the install holds only mesh.json and the archive; it
// waits for that copy, cancellably, and fails with integrity when the copy could not be verified. A runtime file named
// runtime.zip is refused beside an archive. No recipe change.
// Reviewed after the second archive review: a mesh run that is stopped or retired (not current) no longer fails the
// shared verified runtime, so the prerequisite store keeps waiting for the next run's copy. No recipe change.
// Reviewed after xrbuild-live-updates (on main with panel-scene-cursor): host.json may set the startup view and camera
// projection, and the app's cursor style (1-32 characters of a-z and '-'; the host reports it as cursorStyle, the page
// resolves auto and the host's existing whitelist accepts system, ring, ring-dot and arrow); host tests cover each. No recipe change.
// Reviewed again (xrbuild-live-updates, cursor scale): host.json may set the cursor scale, a number from 1 to 5 that the host
// reports as cursorScale (anything else is left out, and the page uses 1); host tests cover it. No recipe change.
// Reviewed again (xrbuild-live-updates on main with packaged-mesh-archive): the combined host sources; this branch's
// host.json startup view, cursor style and cursor scale touch code separate from the archive unpack and verified runtime. No recipe change.
// Reviewed again (xrbuild-live-updates, loading sheet): the packaged mesh's one loading bar (the runtime share, then the
// processor's reports mapped into the rest, never back) changes only the reported progress, not the runtime check;
// host.json may set appVersion (1-32 of letters, digits, '.', '-', '+'), reported to the page. No recipe change.
// Reviewed again (xrbuild-live-updates, held receipt): writing .app-host-build.json retries a rename Windows refuses while
// a reader holds the file (EPERM, EACCES, EBUSY), as manifest saves do; the receipt's content and checks are unchanged. No recipe change.
// Reviewed after rebuild-benchmark: host-build.ts wraps the existing host steps (checks, configure, compile, runtime
// publication, portable verification, plugins) in duration lines for the job log; the same calls run in the same order
// with the same receipts, fingerprints and locks. No recipe change.
// Reviewed after rebuild-skip-current: when a compiled host's portable fingerprint equals the published runtime's and
// that runtime still matches its receipt (the checks resolvedHostPaths makes, now shared as completeHostReceipt and
// verifiedHostRuntime), the rebuild keeps that runtime and writes a receipt with the new source fingerprint; the receipt
// write checks the runtime against both fingerprints again. Any other output is copied and verified as before. The
// compiler invocation and this metadata are unchanged. No recipe change.
// Reviewed after rebuild-skip-current's review fix: RebuildOptions gains contributionsOnly, which runs only the plugins'
// native-rebuild contributions and skips the host and native plugins; a normal build runs the same steps as before.
// No recipe change.
// Reviewed after host-verification-fast: the implementation of the portable verification recipe changed, its rules did
// not. The root search moved to portable-scan.ts and portable-scan-worker.ts with the same windows, overlap, decodings and
// matcher, searched on worker threads for large files; a file whose path and bytes equal a file of the previous runtime,
// verified with the same roots, reviewed supplier hashes and verifier version (the receipt's new portableCheck), is not
// searched again, and every file is still re-hashed. The kept-runtime shortcut now also requires an equal portableCheck,
// so it keeps fewer runtimes, never more. Compiler invocation, metadata and the files a runtime contains are unchanged.
// Reviewed after native-deps-cache: fetched core native dependencies moved from third_party/ to .cache/native-deps/.
// The host and provider-session CMake defaults of XRB_THIRD_PARTY name the new folder and stop early with "run pnpm
// fetch-deps" when the JSON header is missing; host-build.ts passes the core root from coreNativeDepsDir. The panel
// still passes XRB_THIRD_PARTY explicitly, the pinned files are the same, and the sources, flags and metadata of a
// compiled host are unchanged. No recipe change.
// Reviewed after module-api-boundaries: native inputs and portable verification are unchanged. host-build.ts uses
// the published dependency entry and delegates the same CMake variables to pluginCmakeVariables; host-artifacts.ts
// adds the pure hostRuntimeDirectory query. Only these recipe bytes changed; flags, receipts and metadata did not.
// The audited setup resources remain unchanged and the Rebuild metadata test checks both pins together.
// Reviewed after hand-raw-publication-tap: host/src/{main.cpp,host_channel.cpp,host_channel.h,
// raw_hand_publications.h} add passive pre-drop observation and a separate authenticated ordered transport;
// provider-session/{main.cpp,CMakeLists.txt,tests/raw_publication_tests.cpp} attach the same observer and
// its CEF-free fixtures. These seven files alone reproduce the identity delta from the previous reviewed tree.
// No prerequisite consumer, setup resource, admission policy or portable recipe changes. The unchanged
// Rebuild metadata test still requires both the reviewed producer and audited setup resources to agree.
// Reviewed after managed-recorded-input-authority: host/{CMakeLists.txt,src/cef_client.h,
// src/recorded_input_authority.h,tests/host_tests.cpp,tests/recorded_input_authority_tests.{cpp,h}}
// add a core-configured document policy, optional lifecycle hooks and CEF-free policy tests. No production
// route instantiates the authority. Restoring these six inputs alone reproduces the previous reviewed identity.
// Prerequisite consumers, setup resources, dependency pins and portable recipes are unchanged; the Rebuild
// metadata test still requires both the reviewed producer and audited setup resources to agree.
// Reviewed after managed-recorded-input-native-lane: nine existing host source/test/CMake inputs plus
// eight new bridge/session/bounded-lane/fixture inputs add the owned authenticated CEF consumer lane.
// Restoring those seventeen inputs alone reproduces the slice-A identity. Core/dev bootstrap stripping,
// per-context nonces, role/run/counter HMAC, separate transaction capacities and empty compiled kind modes
// do not change prerequisite consumers, setup resources, dependency pins or portable verification recipes.
// The dedicated real-CEF target has synthetic test-only modes; production has no kind adapters or test flags.
// Re-reviewed after native-lane lifecycle fixes: cef_client.h, host_info.cpp and recorded_input_bridge.{cpp,h}
// separate renderer-local context serials from the browser-owned run-wide observation counter. Exact main-frame,
// nonce/serial release fences, finite context bounds and cryptographic bootstrap remain unchanged. Restoring
// these four inputs alone reconstructs the prior B producer; resources, dependency pins and recipes are unchanged.
// Reviewed after input-recorder-desktop-capture: the read-only delivered-input observer (delivered_input.{cpp,h},
// delivered_observer.h), the pure window-message translator (native_input.h), presenter/client/main forwarding of
// buttons, wheel, focus and IME, and the windowless delivered-input-tests target. No prerequisite consumer, setup
// resource, dependency pin or portable verification recipe changes; restoring those inputs restores the prior pin.
// Re-reviewed after the delivered-input review fixes: native IME-end and capture-loss evidence (delivered_input,
// cef_client.h, main.cpp, observer), explicit overflow faults, the recorded-input CEF target link and fixture commands.
// Reviewed after managed-native-mouse-replay (native delivery): host/src/{recorded_mouse.{cpp,h},
// recorded_input_bridge.{cpp,h},host_info.cpp,cef_client.h,presenter.{cpp,h},main.cpp}, host/CMakeLists.txt and
// host/tests/{host_tests.cpp,recorded_input_cef_main.cpp,recorded_mouse_tests.{cpp,h}} add the bounded native mouse
// policy, the private pre-app dispatch guard, real CEF mouse input, live fencing and app-scoped focus/capture loss.
// Restoring these fourteen inputs alone reproduces a4e720e81ca2160fc6cedc389f8bd0b5d637aa46d7c1ce94af464321fb1c06ec.
// Prerequisite consumers, setup resources, dependency pins and portable recipes are unchanged.
// Re-reviewed for production registration: host/src/main.cpp declares only the native mouse mode (mono view, Mouse
// selected) with the current view size; recorded_input_bridge.cpp forwards only an exact runtime stateRecords:1 claim.
// Restoring these two inputs alone reproduces 0d8a0fcbb2053fda8c8115d45723bacfb6346822d66b2bc36b3e62d470c0b674.
// Prerequisite consumers, setup resources, dependency pins and portable recipes are unchanged.
// Re-reviewed after merging input-recorder-desktop-capture: live replay fencing now reads the shared MouseInput (an up
// leaving no button held is neutral evidence), and focus/capture loss reuse its onFocus/onCaptureLost presenter hooks.
// Re-reviewed for the mouse review fixes: recorded_mouse.{cpp,h}, recorded_input_bridge.{cpp,h}, main.cpp and the
// recorded-input CEF fixture add five-button/fractional DevTools routing, live-hold takeover at adoption and native
// cleanup after core-lane loss. Restoring these inputs alone reproduces 18631d64df5d213a6f7e7cb27d72c59614bff1f87a3a78a126549122267e15a8.
// Re-reviewed after the PR 189 follow-ups: private native composition start, renderer-ordered capture loss with its
// deadline fault, new terminal reasons and fixture-only hold/delay commands. No consumer, resource, pin or recipe change.
// Re-reviewed after applied Desktop Pause: the observer's document frame hook, kSetAppliedPause/kAppliedPauseStatus/
// kPauseApplied host channel ids and decoders, main.cpp routing (no kPause=1 for hooked runs) and fixture commands.
// Re-reviewed after the applied-Pause panel fixture: the delivered-input-tests target links status_report.cpp and runs a
// loopback host channel stand-in. Production consumers, resources, pins and recipes are unchanged.
// Re-reviewed after merging managed-native-mouse-replay into applied Desktop Pause: both sides kept unchanged.
// Re-reviewed for review finding 1: delivered_input.{cpp,h} always answer an applied edge (no frontier once observation faulted) and accept edges while the document hook lives. No consumer, resource, pin or recipe change.
// Re-reviewed for review finding 2: applied-Pause commands need the panel's token-derived authority and results go only to the sender (host_channel sender/sendTo, delivered_input, main.cpp, fixture). No consumer, resource, pin or recipe change.
// Re-reviewed for review finding 3: delivered_input.cpp answers an authorized status query without a command id with the hook's current document and applied state. No consumer, resource, pin or recipe change.
// Re-reviewed for second-review finding 1: recorded_input_bridge.{cpp,h} report every replayed press/release (CEF and DevTools routes) and main.cpp counts them for the delivered source; fixture replay-press commands. No consumer, resource, pin or recipe change.
// Re-reviewed for review finding 5: the observer (delivered_observer.h) tracks pointer boundaries into child frame elements and rebases capture-loss counting at the deadline. No consumer, resource, pin or recipe change.
// Re-reviewed for review finding 6: the observer pairs each trusted composition start with a native start and holds settlement until a late native start arrives; fixture ime-start-late/native-start commands. No consumer, resource, pin or recipe change.
// Re-reviewed for the capture-loss rebase removal and orphan composition start drop in delivered_observer.h and the applied-Pause status comment in host_channel.h. No consumer, resource, pin or recipe change.
// Re-reviewed for the mouse replay hardening (PR 193 review follow-ups F1-F3 and their strengthened tests):
// recorded_mouse.cpp refuses CapsLock on the DevTools route and suppresses chorded cleanup moves;
// recorded_input_bridge.{h,cpp} give a takeover its own token-bound deadline (production 5000 ms, with a fixture test
// seam), abandon it on adopt cancel and disarm its guard; the CEF fixture executable gains the fixture-only guard-hold,
// guard-flush and takeover-deadline commands, and the focused policy tests grow. Restoring these inputs alone
// reproduces ce905a2ba7d6f06429b9d0639beae36042077b55e120439b092ad5488a3b7216.
// Reviewed for managed-hand-replay outcome 1: host/src/recorded_lane.h extracts the CEF-free per-kind
// ownership/slot/token bookkeeping; recorded_input_bridge.{cpp,h} and main.cpp route mouse through the
// shared lane and bound Lost cleanup by the existing token deadline. host/CMakeLists.txt adds the pure
// recorded_lane_tests.cpp target; recorded_input_cef_main.cpp routes focus loss and reports held receipts.
// Mouse policy, native packets, prerequisite consumers, setup resources and portable recipes are unchanged.
// Re-reviewed for outcome-1 blocking release cleanup: recorded_input_bridge.cpp bounds an occupied
// reserved cancel slot after core-lane loss even when release() has already ended policy ownership.
// This closes the stale-guard path that could cancel a later live press. No other native input changed.
// Re-reviewed after document-bound Pause liveness (cef_client.h, delivered_input.{cpp,h}) and merging PR 198:
// keep replay transition counting alongside the token-bound takeover deadline, guard disarm, CapsLock refusal and
// chorded cleanup suppression. Restoring those eight native inputs to 13b71ade reproduces 0131d98a195ba193bec5708ce33c7dca3fab39bd899c89b35c4797ade6198762;
// restoring this slice's native inputs to main (63c77dc5) reproduces 33f3612e1a628f04cb2a90062cfed4eb6e312d4646c6fef9c97927ee121b6b3d.
// Prerequisite consumers, audited setup resources, dependency pins and portable recipes remain unchanged.
// Re-reviewed after integrating origin/main 587cc337 (Desktop applied Pause and recorder/native observation):
// recorded_input_bridge.{cpp,h} retain the per-kind lane and bounded release cleanup while forwarding
// mouseTransition through the mouse sink on both CEF and DevTools routes. main.cpp keeps the delivered-input
// transition counter and applied-Pause control path; neither side's ordering or cancellation is dropped.
// This combined source changes no prerequisite consumer, audited setup resource, dependency pin or portable recipe.
// Re-reviewed for transaction-owned cleanup lifetime: recorded_lane.h gives cleanup its document/token/deadline
// at creation and one finish/disarm function for every ending path. recorded_input_bridge.cpp schedules that
// deadline before publishing a guard and uses transaction addresses after live resync. The pure and real-CEF
// cleanup matrices cover pause/blur/release/takeover against live/focus interleavings. Mouse injection, the
// delivered-source transition counter, prerequisite consumers, resources, dependencies and recipes are unchanged.
// Re-reviewed for the coordinator's fail-open invariant: recorded_lane.h centralizes unverified cleanup
// termination (disarm all exact tokens, free both slots, release ownership); recorded_mouse.{cpp,h} add
// failOpen without injecting a release or claiming resync. recorded_input_bridge.cpp binds cancellation to
// its caller and reports cleanup-unverified independently of that caller's lifetime. recorded_lane_tests.cpp
// asserts the invariant over 108 cleanup/interrupt/receipt rows. Prerequisite consumers, audited resources,
// dependency pins and portable recipes remain unchanged.
// Reviewed for CEF-free hands ownership policy and dual-kind lane matrix (189 rows per kind).
// CMake adds the focused hands policy test; production registration and consumers are unchanged here.
// Reviewed for compiled hands lane/advertisement, token-bound runtime cleanup and request-owned
// reserved hand control deadlines. The same terminal function handles failure, loss and abort;
// CMake links the policy into each existing bridge target. Prerequisite resources/recipes stay unchanged.
// Reviewed fixture-only live HANDS channel and stereo metadata in recorded_input_cef_main.cpp:
// synthetic stdin publications, no provider, unchanged production bridge/resources/recipes.
// Re-reviewed fixture-only delayed consumer replies in recorded_input_cef_main.cpp: the real
// four-field renderer envelope is retained and flushed through HostClient's ordinary validator.
// This tests absent/late applied hand receipts without changing production input or native recipes.
// Reviewed for mixed per-kind applied progress in recorded_input_bridge.{cpp,h}: bounded
// operation/kind receipts end each kind's original cleanup independently, ignore late results,
// and initiate surviving-kind cleanup on shared playback failure. Negotiated bind support
// preserves older single-kind peers. Fixture-only selective receipt faults and the two-active-
// kind lane matrix exercise independent deadlines; prerequisite consumers/resources/recipes
// and production input injection remain unchanged.
// Re-reviewed compatibility fix: consumerBinding preserves the legacy three-field bind;
// ready's request marker is distinct from confirmed kindResults support. Only new peers
// receive a separate confirmation; older hosts/runtimes retain single-kind behavior.
// Re-reviewed terminal audit: recorded_lane.h notifies unverified owned endings even
// without a transaction, before per-transaction diagnostics. BrowserBridge starts sibling
// cleanup there (focus loss, abandon/navigation/cancel included), retaining original tokens
// and deadlines. Faults initiate bounded cleanup; verified siblings and already-ended kinds
// are not re-ended. The pure no-transaction regression and real CEF focus matrix cover this.
// Reviewed fixture-only continuous live publication in recorded_input_cef_main.cpp:
// a bounded selected synthetic pose receives a new native capture timestamp at 60 Hz,
// with explicit Stop. HTTP chooses pose, not historical time; real live-channel support
// can remain continuous under fixture load. No production source, gate, recipe or resource changes.
// Reviewed after dev-sandbox-cleanup: only host-artifacts.ts changed. resolvedHostPaths takes a reader lease on the
// resolved host runtime and treats an automatic retention maintenance lock as no rebuild. Native sources, CMake recipe,
// flags, receipts, metadata and the audited setup resources are unchanged.
// Reviewed after app-development-fixes item 28: app_icon.h/.cpp load the window's big and small icons before the window
// exists (loadWindowIcons), presenter.h/.cpp register them on the window class (RegisterClassExW hIcon/hIconSm, then
// WM_SETICON) and main.cpp loads them before createWindow instead of applying one after. Only the window icon changes;
// prerequisite capability, gates, recorded input, CMake recipe, flags, receipts, metadata and resources are unchanged.
// Reviewed for the opt-in hand timeline: the changed native inputs add timing-only provider ABI callbacks,
// local document-scoped timing messages, presenter observation, bounded export and their fixtures. The
// prerequisite dialog still bypasses the app's bindings. No change to prerequisite consumers, audited setup
// resources, dependency pins, build recipes or admission checks. Before these twelve native changes the
// producer fingerprint was cf5888501ba536ff99c78b10d0d4695d3df511aa4739576d0aa61b53a88ea510.
// Reviewed for verified monitor placement (run-preset-cutover): builtin_placement.h/.cpp verify the managed monitor's
// target key against live display topology and report @monitor-placement; builtin_providers.cpp, main.cpp and
// presenter.h/.cpp place the window on that target only, with no primary fallback. The prerequisite dialog, its
// capability, consumers, audited setup resources, dependency pins, build recipe and admission checks are unchanged.
// Before these changes the producer fingerprint was 7e48683b7e22d73d5b8e773c1ff56606ef6a3a4e20661b4c7b3c323cb1259735.
// Reviewed for native-host-ci-repair: delivered_observer.h splits its observer script into three adjacent raw
// literals below MSVC's C2026 limit; the concatenated script is byte-identical (18180 bytes, SHA-256
// 921a176222d8ada3c96a234a234155096ef101197e5b23c646318f51e19dc76d). provider-session/CMakeLists.txt only renames
// its test input DLL to app_session_test.dll. No consumer, resource, dependency pin or build recipe change.
// Restoring the CMake file alone reproduces 313e2c62252fef24eac8ab88e889cae759db2539ddbe5661214c8e30d7798067;
// restoring both inputs reproduces 4856e7fa7cce7f57c4c82e8281ab25dd5cb374af9ded4353b04bb7c37d6555ad.
// Reviewed for the page frame-rate governor: frame_governor.h is new, and main.cpp, args.cpp/.h, debug_topics.cpp/.h,
// host_config.cpp/.h and status_report.h read the tracker's inference timing, step the page frame rate through
// SetWindowlessFrameRate and publish it on the Session card. The prerequisite dialog, its capability, consumers, audited
// setup resources, dependency pins, build recipe and admission checks are unchanged. Before this change the producer
// fingerprint was f75d8897578bbbbf3ef5339cf8b94fb4cd4ed6c9bd1f995580a74ef2b2874351.
// Reviewed for the optional joint-frames-v1 mesh capability: packaged_mesh.cpp validates a hand's jointFrames, accepts the name in a
// package declaration, answers it only to a page that offered it and relays the field only to a processor that declared it.
// The prerequisite dialog, its capability, consumers, audited setup resources, dependency pins, build recipe and admission
// checks are unchanged. Before this change the producer fingerprint was 8e5588c7dfefdb025cdeaf6581930a8e1df84a5fa88f13e8fc532a2e7b22f08d.
// Reviewed for the Windows mesh fixture cleanup wait: packaged_mesh.{cpp,h} add jobForTest(), declared and defined only
// under PACKAGED_MESH_TESTING, which only the packaged-mesh-tests target defines; app-host compiles the same code. The
// fixture sources that wait on it are not producer inputs. Prerequisite consumers, audited setup resources, dependency
// pins, build recipe and admission checks are unchanged. Restoring these two inputs alone reproduces the previous
// producer fingerprint b4ba6fdf0a30e8a434aed8a73055dfe56fbb215938f8418741a6980722d436f6.
// Reviewed over the fixture-wait producer: the thumb-rest extension changes only packaged gateway negotiation,
// frame validation and relay. The prerequisite capability, admission checks, setup resources and build recipe are unchanged.
// Reviewed for the standalone Hands save boundary: raw_hand_publications.h adds an ordered frontier
// on the existing observer connection, and raw_publication_tests.cpp exercises its ordering and retirement.
// This does not change prerequisite consumers, setup resources, dependency pins, build recipes or admission checks.
// The managed host reads pacing commands only from its launch pipe, not from prerequisite documents.
// Governor measurements, status fields and native tests do not alter setup resources, recipes or admission checks.
// Reviewed for Sync render with tracking's tuning: frame_governor.h takes a floor, tracking target and rate step,
// host_config.cpp reads them from the host config, main.cpp from its launch pipe, and status_report.cpp reports them.
// Prerequisite consumers, setup resources, dependency pins, build recipe and admission checks are unchanged. Before this
// change the producer fingerprint was e2996469520da210e2eb5bb874e15ea833e46228f0ef3fd2886e429912c80e99.
// Reviewed for host-driven page frames: frame_pacer.h is new and decides when the host starts a page frame, on its clock or
// after a tracking pass. main.cpp enables external begin frames only when Sync render with tracking is on at launch with a
// hand input, and waits on the swap chain's frame slot or a tracker wake; presenter.h/.cpp make that swap chain waitable;
// frame_governor.h holds new frame-rate cuts during a trial; CMakeLists.txt links winmm; host_tests.cpp tests the pacer.
// The loop still pumps the prerequisite dialog on every pass. Its capability, consumers, audited setup resources, dependency
// pins, build recipe and admission checks are unchanged. Restoring these seven inputs alone reproduces the previous
// producer fingerprint 69fba75b02145a9cea25f37793620a8621fc912b3b58a13fd5e490251a991ee6.
// Reviewed for keeping every host-started page frame: frame_pacer.h adds browserFrameRate() and keeps the clock's frames at
// least half an interval apart; main.cpp sets the browser's windowless frame rate to twice the page limit only while the host
// drives page frames; host_tests.cpp tests the clock through late wakes. The prerequisite dialog, its capability, consumers,
// audited setup resources, dependency pins, build recipe and admission checks are unchanged. Restoring these three inputs
// alone reproduces the previous producer fingerprint f640f7e11d2cabd2527d92dfabccb329606b824f2f73c3e096b6665d587e1ee8.
// Reviewed for the FPS widget: debug_topics.cpp labels the Session card's handsHz field Tracking, fps and drops its Hz
// unit, and host_tests.cpp pins that label. The prerequisite dialog, its capability, consumers, audited setup resources,
// dependency pins, build recipe and admission checks are unchanged. Restoring these two inputs alone reproduces the
// previous producer fingerprint f640f7e11d2cabd2527d92dfabccb329606b824f2f73c3e096b6665d587e1ee8.
// Reviewed for the Sync render guard: frame_governor.h measures a per-input baseline and judges cuts on 3 s windows, frame_pacer.h
// starts page frames at hand publication and keeps following only while it beats the clock, main.cpp wires both and names tracking
// readings in fps, and CMakeLists.txt builds the new standalone frame-governor-tests, whose sources move the governor and pacer
// tests out of host_tests.cpp. The prerequisite dialog, its capability, consumers, audited setup resources, dependency pins, build
// recipe and admission checks are unchanged. Removing the two new test files and restoring these four inputs and host_tests.cpp
// reproduces the producer fingerprint 0b433c6d67f410f46524fcbbefda97d29490d377b78d4ff86a1b99847e4010cd of the FPS widget review above.
// Reviewed for Eye width: host_channel.h adds shownEyeWidth(), the width one eye is shown at inside the window, and kView
// carries it as a fourth u16; main.cpp reports it as eye.shownWidth in the page's host info and in every kView; host_tests.cpp
// pins the rule. The prerequisite dialog, its capability, consumers, audited setup resources, dependency pins, build recipe
// and admission checks are unchanged. Restoring these three inputs alone reproduces the previous producer fingerprint
// be0756719f2dd7feb5138c243607faf191e2c02109961a8d7338c663f84e0fd9.
// Reviewed after page-frame-turn-signal: plugin ABI 1.4 appends the optional page_frame_done callback (size-checked
// like the older members, so pre-1.4 plugins load unchanged); host/src/{page_frame_turn.h,presenter.cpp,presenter.h,
// providers.cpp,providers.h,main.cpp} queue one D3D11 event query per page frame after the copy and report it to the
// running inputs that set the callback, with a 100 ms limit and a 1 ms loop wake while a frame is in flight; the
// plugin SDK test plugin opts in under a config flag, and host/tests/host_tests.cpp checks the queue and runs the real
// app-host once with it. The prerequisite dialog, its capability, consumers, audited setup resources, dependency pins,
// build recipe and admission checks are unchanged. Restoring these inputs and host_tests.cpp reproduces the producer
// fingerprint a81517899715492af4510572ffe784ca1180df720320ade22d847a5faef6df9e of the review above. No recipe change.
// Reviewed after mark-frames-after-hand-pass: plugin ABI 1.5 appends after_hand_pass and a reserved word to
// XrbPageFrameDoneV1 (readers check the event's size, so 1.4 plugins load unchanged); frame_pacer.h records whether a
// published hand frame started the frame, main.cpp passes it to the presenter when it starts the frame, and
// page_frame_turn.h reports it with the frame, presenter.h keeps the mark and presenter.cpp hands it to the page-frame queue; the test plugin logs it, and host_tests.cpp and frame_governor_tests.h
// check it. The prerequisite dialog, its capability, consumers, audited setup resources, dependency pins, build recipe
// and admission checks are unchanged. Restoring these inputs and the two test files reproduces the producer fingerprint
// 6c428403aea4c10fac314086020059ecb432f39b468457542e8936e139d2a88e of the review above. No recipe change.
// Reviewed after live-debug-overlay-options: debug_shortcut.h reads a shortcut from its text and rebinds it, keeping the
// overlay's visibility; main.cpp takes "k<shortcut>\n" on the launching panel's control pipe (a shortcut registered at
// launch only) and reports the shortcut it listens for as debugShortcut in its status line (status_report.{h,cpp});
// host_tests.cpp checks both. The prerequisite dialog, its capability, consumers, audited setup resources, dependency
// pins, build recipe and admission checks are unchanged. Restoring these inputs and host_tests.cpp reproduces the
// producer fingerprint bcaabe010849f811ef93d04a9ad12f3819b1b8118241e8e09e9f3bdd58e3faa6 of the review above. No recipe change.
// Reviewed for the in-use rows on the Debug cards: debug_topics.h and debug_topics.cpp add InputInUse, which reads the run
// config's inUse (exact status lines per selected input, listed by the panel) and adds the core.session fields inUse1, inUse2,
// ... under their labels; status_report.h carries the values, main.cpp hands each input status line to it, and host_tests.cpp
// checks it. The host only compares strings and compiles no pattern. The prerequisite dialog, its capability, consumers,
// audited setup resources, dependency pins, build recipe and admission checks are unchanged. Restoring these inputs and
// host_tests.cpp reproduces the producer fingerprint dc1cb5a9f26ea5e7cf82082a119ba24e5729bb57566495dde1dcad0e504b5c10 of the
// review above. No recipe change.
// Reviewed after measured-display-lead: display_delay.h measures the delay from each page frame's copy to the vblank that
// first showed it from DXGI frame statistics (no GPU query); presenter.h and presenter.cpp feed it after each copy and
// Present, host_channel.h adds kDisplay = 26 and main.cpp publishes it after every presented frame and adds its median to
// the page painted log line; host_tests.cpp checks it. The prerequisite dialog, its capability, consumers, audited setup
// resources, dependency pins, build recipe and admission checks are unchanged. Restoring these inputs reproduces the
// producer fingerprint 40ed58558d84029899d198e8f2814513bf26c7b41b6fabe1e8cb638d088af490 of the review above. No recipe change.
// Reviewed after show-machine-drives: machine_topics.h and machine_topics.cpp add Drive, CounterSource::drives and the
// core.machine values driveCUsed, driveCTotal, ...; machine_drives_win.cpp reads the fixed drives with a letter through
// the system's own volume calls, each volume once under its own letter (skipping subst and other alias letters and unreadable
// drives), machine_counters_win.h declares it and its letter choice, machine_counters_win.cpp and CMakeLists.txt add it to
// the host and host-tests, and host_tests.cpp checks it. The prerequisite dialog, its
// capability, consumers, audited setup resources, dependency pins, build recipe and admission checks are unchanged.
// Restoring these inputs reproduces the producer fingerprint f2b35a21eaae4a4b6ce8804131373a84965b6a269c61a657a0c55c6f9fa6d9fc
// of the review above. No recipe change.
// Reviewed after the page rate limit moved to the FPS card: debug_topics.cpp stops declaring pageFpsCap on the core.session
// topic (the values still carry it), and host_tests.cpp expects the shorter field list. Restoring these inputs reproduces
// the producer fingerprint f3bb0083cf9ba4dabacbda810c27c13779d2516e7e80d7e8e447a09168df812d. No recipe change.
// Reviewed after present-next-refresh: the launch option --present-next-refresh (args.cpp/.h) makes main.cpp create a waitable swap chain with
// Sync render with tracking off, sleep on the frame-latency handle and CEF's own work request (cef_client.h) and present through the new
// device-free present_gate.h; presenter.cpp/.h read the monitor's refresh period; frame_governor_tests.h tests the gate. The option was off by
// default at this review, so without it every path was as before; a later review below makes it the default.
// The prerequisite dialog, its capability, consumers, audited setup resources, dependency pins, build recipe and admission
// checks are unchanged. Restoring these inputs and the test file reproduces the producer fingerprint
// f3bb0083cf9ba4dabacbda810c27c13779d2516e7e80d7e8e447a09168df812d of the review above. No recipe change.
// Reviewed for build-tool names in packages: main.cpp passes each plugin its host block (exeDir, dataDir, pluginDir,
// debugImages, view) under the config key "host" instead of the short build-tool name, and provider-session/main.cpp
// fills the same key; xrb_plugin.h tags each struct App* behind its unchanged Xrb* typedef, so plugin binaries' RTTI no
// longer carries the name, and its hand layout assertion's message no longer names the type. The ABI's layout, symbols and version are unchanged. The prerequisite dialog, its capability,
// consumers, audited setup resources, dependency pins, build recipe and admission checks are unchanged. Restoring these
// three inputs reproduces the producer fingerprint b481921a4660203c9e2f878b513a2da93141b10cda03547bd8009c9efe2a813f of
// the review above. No recipe change.
// Reviewed for wrist records in the hand timeline: hand_timeline.h adds the drawnWrist and poseWrist kinds with x, y, z in
// micrometres, validPageRecord (6 numbers for the page's timing kinds, 9 only for a wrist kind, finite, within 100 m),
// pageEvent and writeEvent, and raises the run capacity to 131,072 records and the page quota to 65,536; cef_client.h and
// host_info.cpp take 6 or 9 numbers and both call validPageRecord; host_tests.cpp checks it. The prerequisite dialog, its
// capability, consumers, audited setup resources, dependency pins, build recipe and admission checks are unchanged.
// Restoring these inputs and host_tests.cpp reproduces the producer fingerprint
// 5b25566da3fc99dce484f5e36ae5e3d3efdf3d9278cc765eafa86ea5bc5de1cc of the review above. No recipe change.
// Reviewed after the in-use Session field check: host_tests.cpp alone changes. Its in-use check reads the count of the host's own
// core.session fields from the list its core topics check types, so it expects inUse1 right after them. No host source changes.
// The prerequisite dialog, its capability, consumers, audited setup resources, dependency pins, build recipe and admission checks
// are unchanged. Restoring the test file reproduces the producer fingerprint
// f0df9b894cd367c171cb56572ab4f7f50ab9b82ccbdcecad6e6e853639d136c4 of the review above. No recipe change.
// Reviewed after the next-refresh present became the default: args.h/args.cpp start --present-next-refresh on, and =off, =0 or =false
// turns it off for one run; present_gate.h adds presentgate::Path, the device-free choice of a waitable swap chain, the present-on-paint loop
// and the "[host] present ..." start line that main.cpp now feeds instead of choosing inline; cef_client.h's comment names the path, not the
// option; host_tests.cpp checks the parsing and frame_governor_tests.h each branch of the choice. Sync render with tracking on, a run with no
// hand input, the hidden diagnostic renderer and icon renders keep their paths, so the next-refresh present now runs by default for a hand
// input shown on a display with Sync off, packaged hosts included. The prerequisite dialog, its capability, consumers, audited setup resources,
// dependency pins, build recipe and admission checks are unchanged. Restoring these inputs and the two test files reproduces the producer
// fingerprint 33d5f623bfae1a3c32c8fdbf7e464cf8756d66f56fb06d7c50bc6362622fd717 this pin replaces. No recipe change.
// Reviewed for whole provider event lines: provider-session/main.cpp writes each @provider event through the new
// provider_events.h, which builds the line and writes it with one fwrite, so a LOGI line from the transport thread can no
// longer land inside an event; tests/frame_tests.cpp races a logging thread against event writes and reads them through a
// pipe, the way the panel reads the worker, so the test writes no temp file. No host source changes.
// Recipe change: host-artifacts.ts lists provider_events.h among the provider-session sources, so this fingerprint, the
// host build key and Rebuild freshness cover it. The prerequisite dialog, its capability, consumers, audited setup resources,
// dependency pins and admission checks are unchanged. Restoring these four inputs reproduces the producer fingerprint
// 6b4177d67b7be0b8e29ee082223f4173addb6c89fa72b0e3905aaa4db4e70726 of the review above.
// Reviewed for tracker scores a little over 1: host_channel.h adds kMaxHandScore (1.25), and provider-session/published_frame.h
// and raw_hand_publications.h admit a joint score up to it instead of up to 1, passing it unchanged; a score of 2 is still
// refused. tests/frame_tests.cpp and tests/raw_publication_tests.cpp check a 1.0408 score from the Oct 8 2026 rig recording.
// The prerequisite dialog, its capability, consumers, audited setup resources, dependency pins, build recipe and admission
// checks are unchanged. Restoring these five inputs reproduces the producer fingerprint
// 6cf43a93ed388403f3d06181a35e5376c68e36f6994d33e78fdfaa375e84b356 of the review above.
// Recipe change: host-build.ts records a source fingerprint with each plugin build and judges plugin freshness by it. The
// host's own build, its inputs, the prerequisite dialog and admission checks are unchanged.
// Published mesh connect retries reuse the epoch bound by mesh_admission.h before streaming and keep one in-flight
// exchange in mesh_page_bridge.cpp. In packaged_mesh.cpp the first valid frame, not the connect reply, starts the
// active-consumer watchdog for the bridge. Prerequisite capability, setup resources, dependency pins and recipe are unchanged.
// Frozen legacy packages choose their data directory from dataFolder and may move an earlier folder without merging or deleting.
// New package identities and standalone hosts choose owned roots without migration; APP_HOST_LOG_DIR still relocates only logs.
// The prerequisite runtime, its stores and verification, dependency pins and portable build recipe are unchanged.
// Reviewed for the Session build version: main.cpp gives debug_topics.cpp the same validated launch version as
// host info. Only core.session gains a field; setup resources, prerequisite admission and the build recipe are unchanged.
// Ownership marker fixtures use binary output so Windows does not translate the stored LF bytes; production inputs are unchanged.
// Windows package startup backs up the selected root before opening logs or starting the prerequisite consumer.
// Marked roots, panel overrides, standalone storage and legacy contracts retain their flows. No change to
// prerequisite admission, resources, dependencies or the host build recipe.
// Reviewed for the microphone on Desktop: microphone_permission.h answers the page's media requests and grants only the
// microphone alone, to the launch page's origin, when the launch config says "microphone": true (host_config.cpp reads
// it; cef_client.h and main.cpp install the handler). Every other request is refused as before. Prerequisite admission,
// setup resources, dependency pins and the host build recipe are unchanged.
// A display that leaves the page size to the window: main.cpp resizes the page to the window's client area after the
// window is resized (host_channel.h followWindowEye), as a view switch resizes it. No change to prerequisite admission,
// resources, dependencies or the host build recipe.

// Reviewed for the held window: presenter.cpp shows a window the panel started hidden with a second ShowWindow when the
// first leaves it invisible. Prerequisite admission, setup resources, dependency pins and the host build recipe are unchanged.

// Reviewed for PC video: video_recorder.cpp/.h record the page with FFmpeg on the GPU into a fragmented MP4 (H.264, HEVC or AV1), adopt
// the empty file the panel reserved, named by its file identity and opened without write or delete sharing, and write only what the encoder produced; presenter.cpp/.h tap the page on the render thread; main.cpp adds
// the --video-formats key and probe query, which runs before the app host starts and never reaches prerequisite admission; and
// host_tests.cpp covers the recorder. CMakeLists.txt links FFmpeg's libraries delay-loaded and stages them with ffmpeg.exe and
// ffprobe.exe beside the host through a build target that runs on every build, so a changed notice is copied too. Setup resources, prerequisite admission and dependency pins other than FFmpeg's are unchanged.
// Reviewed for one-eye video: video_recorder.cpp copies and encodes only the left half of a stereo page, and refuses Intel before
// it builds any frames; main.cpp and host_tests.cpp follow. Prerequisite admission, setup resources and dependency pins are unchanged.
// Reviewed for the Intel refusal by vendor: video_recorder.cpp/.h add refusalFor(), which unavailableOn() applies to the rendering device before
// any frame or encoder is set up, and host_tests.cpp starts the Recorder on an Intel adapter named by DXGI and asserts the fixed Intel reason, no proven frame and an unchanged reserved file. Prerequisite admission, setup resources and dependency pins are unchanged.
// Reviewed for the Intel refusal's frame-setup witness: video_recorder.cpp/.h count the frame pools Start sets up (frameSetups()) and host_tests.cpp asserts
// an Intel refusal set up none and left the reserved file's identity unchanged. Prerequisite admission, setup resources and dependency pins are unchanged.
// Reviewed for the Intel refusal test's start with an otherwise valid reservation: host_tests.cpp reserves an empty file, passes its independently read identity to Recorder::start
// and asserts the same file stays empty. frameSetups() counts entries into makeFrames, probes included. Prerequisite admission, setup resources and dependency pins are unchanged.
export const REVIEWED_PREREQUISITE_PRODUCER = 'ab80c1284372844cff1005ffad998bcffbcdc1769c83159e084b92773503b7c8';
const recipe = ['packages/control-panel/src/host-build.ts', 'packages/control-panel/src/host-artifacts.ts', 'packages/control-panel/src/portable-native.ts'];
export async function prerequisiteProducerFingerprint(repo: string): Promise<string> {
  const files: string[] = [];
  const walk = async (file: string) => {
    await plainPath(file);
    const stat = await fs.lstat(file);
    if (stat.isDirectory()) for (const name of (await fs.readdir(file)).sort()) await walk(path.join(file, name));
    else if (stat.isFile() && stat.nlink === 1) files.push(file);
    else throw new Error('Unsafe prerequisite producer input');
  };
  for (const file of [...hostPaths(repo).sources, ...recipe.map(name => path.join(repo, name))]) await walk(file);
  const hash = createHash('sha256').update('user-prerequisite-v1\0portable-policy-1\0');
  for (const file of [...new Set(files)].sort()) {
    const relative = path.relative(repo, file).split(path.sep).join('/');
    const bytes = await fs.readFile(file);
    hash.update(relative).update('\0').update(/\.(?:cpp|cc|c|h|hpp|cmake|txt|json|ts|html|js|md|rc|manifest)$|CMakeLists\.txt$/i.test(file) ? bytes.toString('utf8').replace(/\r\n/g, '\n') : bytes).update('\0');
  }
  return hash.digest('hex');
}

/** Called by the checked managed builder before it seals/copies the immutable runtime. */
export async function writePrerequisiteHostMetadata(repo: string, runtime: string) {
  // Unenrolled/older source trees still build ordinary runtimes without this
  // optional capability. They must not inherit stale metadata from an old build.
  const producer = await prerequisiteProducerFingerprint(repo).catch(() => undefined);
  const file = path.join(runtime, 'host-prerequisites.json');
  if (producer !== REVIEWED_PREREQUISITE_PRODUCER) { await fs.rm(file, { force: true }); return; }
  const resources = (await buildPrerequisiteResources()).hashes;
  const files = { 'app-host.exe': await digest(path.join(runtime, 'app-host.exe')), 'mesh-supervisor.exe': await digest(path.join(runtime, 'mesh-supervisor.exe')) };
  await fs.writeFile(file, JSON.stringify({ version: 1, capabilities: ['user-prerequisite-v1'], producer, files, resources }) + '\n');
}

/** Sidecar consistency is insufficient: require the current core's sealed managed generation. */
export async function assertManagedPrerequisiteProducer(repo: string, runtime: string, producer: unknown) {
  if (producer !== REVIEWED_PREREQUISITE_PRODUCER || producer !== await prerequisiteProducerFingerprint(repo)) throw new Error('Unreviewed prerequisite producer');
  // Only an immutable r-generation in the owning core-bound managed cache qualifies.
  if (!/^r-[a-zA-Z0-9]{6}$/.test(path.basename(runtime))) throw new Error('Unmanaged prerequisite runtime');
  const workspace = path.resolve(runtime, '../../../..');
  const resolved = await resolvedHostPaths(repo, workspace);
  if (!resolved.rebuilt || resolved.problem || path.resolve(resolved.releaseDir) !== path.resolve(runtime)) throw new Error('Stale or foreign prerequisite runtime');
}
