# Design

## Context

See proposal.md for motivation and specs/packaged-prerequisites/spec.md for the changed contract. Baseline is the merged foundation and native runtime, including the archived first-run-prerequisite-native change and docs/user-prerequisites.md.

Observed boundaries:

- `prerequisite-support.ts` checks sidecar/artifact/resource consistency but its audited native artifact registry is empty. Matching self-reported metadata alone intentionally cannot grant capability.
- `hand-mesh-package.ts` freezes checked tools and shared resources, but explicitly refuses `desktop-export`. Desktop does not advertise prerequisite target support; target checks currently reject source-requiring consumers.
- `source-staging.ts` copies native closure members into `native/`, renames the host, and preserves vendor-review bindings, but does not propagate the first-party setup-resource proof to those destinations. Removing the explicit refusal alone is unsafe.
- `prerequisite_dialog.cpp` implements the trusted local CEF surface, declared-extension Downloads/Documents picker, browser/frame/nonce fencing and choose/install/cancel/hide messages. It lacks open-help and the native parser rejects helpLink.
- The packaged adapter and native lifecycle currently distinguish Cancel from X/Escape: hide leaves bounded work running. The owner's final rule supersedes that behavior only for packages.
- PR 123 owns the required-file action row, optional-help JS contract, shared view/styles and adapters. It is open at planning time. PR 122 owns authenticated published-app mesh admission and its native host integration; it too is open. No overlapping implementation is included in this planning commit.

## Goals / Non-Goals

**Goals:** close the verified production delivery path, not add another fixture bypass; retain exact local converter/store enforcement and CPU policy; use the actual shared dialog in Desktop and station-style installed layouts; prove real-package behavior across both Embed modes while app/skeleton remain responsive.

**Non-goals:** a second dialog, style/layout redesign, panel install changes, a new published-content bridge, a general URL/process launcher, user-store migration, ambient converter discovery, private source changes or loosening binary branding/path/integrity gates. Real proprietary archive accuracy, different-account/hardware certification and a private station installer cannot be certified by a neutral fixture. These require their owners' explicit destination measurements.

## Decisions

### 1. Complete native help without creating a renderer-controlled opener

Use exactly PR 123's optional top-level helpLink shape and shared acceptance/rejection corpus: one 1–40-character plain caption, one bounded absolute HTTPS URL of at most 2048 characters, exact keys, and no credentials, controls, whitespace, backslashes, unsafe forms or malformed escapes. Omission retains current behavior. Native parsing repeats validation before retaining an immutable declaration; it does not trust a JS validation result.

Add `bridge.openHelp()` that sends only `open-help` with null. The existing browser/main-frame/document/nonce checks must run before dispatch, and a missing declaration or any non-null operand opens nothing. Production uses a narrow Windows system-browser opener with the fixed open verb and separately passed validated URL, never shell concatenation or host navigation. Tests inject a recorded opener into the native dialog to assert the exact declared destination and rejection of forged/foreign/stale requests. Existing browse/popup/subresource denials remain untouched.

Alternative rejected: href/window.open, accepting a renderer target, or exposing external opening through ordinary app host information.

### 2. Make packaged close the cancellation action without redesigning the shared view

After PR 123 merges, add the smallest adapter policy hook needed by its view: packaged mode does not offer Cancel and retains Install in place, disabled while running. The panel retains its existing default Cancel behavior and geometry. No stylesheet changes or button relocation are planned. Shared hooks must express behavior, not supplier-specific conditions.

X/Escape and the native window close affordance all converge on host-owned cancellation and current-launch attachment suppression. Closing must remain prompt: cancellation/drain, process-tree termination, selection revocation and cleanup occur through the existing owned worker/lifecycle. A dialog disappearing cannot orphan conversion. App exit uses the same cancellation ownership and existing kill-on-close protection; process crashes retain the existing journal recovery. Handle completion racing cancellation by retaining only a fully checked publication, never attaching to the dismissed consumer epoch. A later compatible app can reuse that valid store; otherwise it asks again. No persistent dismissal or permanent opt-out is added.

Alternative rejected: silently disabling a hidden Cancel node in native JavaScript, leaving hidden conversion running contrary to the final rule, or changing the panel's cancellation contract.

### 3. Enroll reviewed artifacts and consumers instead of bypassing admission

Keep capability consistency and authority separate. Build the production host/supervisor freshly after the native and dependency changes, pass existing portability/branding/path checks, review that exact executable/resource set and enroll its exact hashes in the audited native registry. Bind sidecar files/resources to those bytes. A sidecar is generated only for a reviewed set; no environment variable, plugin flag, arbitrary local binary or self-asserted JSON enables support. Changed/unenrolled rebuilt artifacts continue to refuse affected prerequisite delivery until reviewed; ordinary packages remain unaffected. Do not rely on stale pooled outputs.

Enroll Desktop's real build entry and the common station-style built-tree/final-artifact contract. Both must copy frozen host configuration, the CPU mesh/converter inventory, supervisor and pinned setup resources relative to one installed host root. Use installed-path reconciliation, not a target success receipt, before publication. Test the station-style mapping with a neutral target that actually builds a container and launches its reconstructed installed host; this proves the public contract without editing or claiming certification of a private installer.

Both Embed modes retain identical hand/prerequisite bytes. Online mode consumes PR 122's merged authenticated app-content admission; it must not be enabled with the old local-only path or a wildcard-origin exception. Do not edit that task's native files while it is in progress, and do not duplicate its implementation. If reviewed neutral binaries or a complete target path cannot pass existing gates, retain refusal and report the exact blocker instead of weakening the gates.

Alternative rejected: simply making the empty registry unconditional, trusting metadata/probe exit zero, adding fake host hashes, treating lower-level staging as a working package, or having Embed turn off local hands.

### 4. Native export needs explicit destination-bound provenance

Remove the desktop-export refusal only after `prepareSourceDelivery` preserves the same checked native closure and its final host-relative paths. Carry the existing first-party resource authority through an explicit resolver-owned mapping from staged resources to the source export's exact `native/prerequisites/` destinations. Extend that authority narrowly: byte hashes, core provenance and exact audited non-visible marker counts still apply; a plugin cannot mint or serialize it. Preserve all vendor-review, machine-path, credential, author-path, unsafe-name and binary gates.

Reconcile the extracted ZIP's full native subset, frozen config and launchers, not merely the pre-ZIP source tree. Run the extracted native launcher against the neutral declaration without original checkout/workspace access. Retain refusal for unsupported source-requiring platform targets; support for the explicit Desktop-native export producer is not a blanket grant to every consumer that requests source.

Alternative rejected: stripping the declaration/resources, renaming shared CSS classes, broad scanner exclusions, or dropping resource proof during source remapping.

### 5. Real built packages are the integration boundary

Add a neutral fixture plugin implementing the existing private framed broker protocol and processor prerequisite acknowledgement. Build through the actual admission, staging, target, final-readback and extraction path with freshly built production host/supervisor, not the existing fixture helper that temporarily removes the declaration to pass admission. No author store or real account data is a build input.

The fixture's known-folder child is uniquely task-owned and cleaned with ownership checks, without a production store-root override or a test-only host binary standing in for production capability. Generate neutral archive input outside the checkout. Use native test hooks only in the dedicated native harness for deterministic URL opener, folder/permission/fault injection and browser spoofing; keep that evidence separate from production-package runs. Sequential app identities exercise cross-app reuse without claiming the host singleton permits two windows.

Acceptance matrix:

| Boundary | Required checks |
| --- | --- |
| Desktop Embed on/off | Missing store shows actual shared native dialog while app/skeleton continue; local file selection and declared filter/Downloads default work; valid install hides the entire file row and permits acknowledged mesh attachment |
| Second app / tamper | Another compatible packaged identity checks silently; tampered/incompatible bytes are rejected and repaired by reinstall, never authorized by a stale success flag |
| Station-style installed layout | The real neutral target's final container reconstructs under a relocated host root and exercises the same dialog/store in both modes; private installer/hardware acceptance remains separately recorded |
| Native source export | Extracted native source launcher runs the same first-run path with checked declaration/tools/resources and no author data or workspace dependency |
| Close / quit / crash | No packaged Cancel; disabled stationary Install; X/Escape keep app running and end conversion; quit kills owned children; restart recovers interrupted publication without manual deletion |
| Help / ownership | Native injected opener sees only declared immutable HTTPS; absent/malformed/help-target/foreign/stale requests open nothing; ordinary navigation/popups remain blocked |
| Compatibility | No declaration/no Hand/disabled mesh, existing panel authoring and non-prerequisite Desktop/export behavior retain their existing contract |
| Presentation / privacy | Actual visible setup text has no build-tool name and no new licence/notice message; portable artifacts/reports contain no archive, model/store data or user-data digests |

Use targeted local control-panel/Desktop/browser fixtures and freshly built native prerequisite/dialog/host tests. The brief's final Rules and shared delivery skill prohibit full local suites: dispatch the existing full CI workflow on the exact pushed implementation ref for complete control-panel/Desktop suites and fresh native build/tests, ensuring the new package cases are enrolled. Record the run/head and report immediately, not after waiting for CI. Planning runs only metadata/spec/body/name checks and claims no runtime result. Store disposable output and proof pictures in the crew task folder; stop every owned host/server/worker before reporting.

## Coordination and exact shared files

Before PR 123 merges, implementation stays in native and packaging files. After it merges, the anticipated minimal shared behavior changes are:

- `packages/control-panel/ui/packaged-setup.js`: packaged-only no-Cancel policy and close notification; consume its existing help operation unchanged.
- `packages/control-panel/ui/mesh-setup-view.js`: adapter policy hook to keep disabled Install instead of switching to Cancel, retaining authored nodes/layout and panel defaults.
- `packages/control-panel/src/prerequisite-resources.ts`: deliberately reviewed exact resource hashes/marker pins after those behavior-only changes.
- Focused shared adapter/browser tests and relevant docs. No planned `hands.css`, `design-system.css`, panel-adapter or Design gallery changes.

Reconcile the spec delta with PR 123's finalized spec before implementation publication so its optional-help/action-row scenarios are preserved. Avoid PR 122's native `main.cpp`, `cef_client.h`, `host_info.cpp`, `mesh_admission.h` and `mesh_page_bridge.*`; consume its merged result. Any indispensable shared packaging hunk is applied after its merge, not to its working copy. Private handoff documents are read-only input; no private literals/links/paths are copied into public files.

## Risks / Trade-offs

- Exact artifact enrollment becomes stale after native/resource edits -> review and bind the final fresh set; keep explicit refusals for every other set rather than broadening capability trust.
- Native help URL parsing drifts from JS -> one neutral acceptance/rejection corpus and injected-opener bridge tests; fail closed on ambiguity.
- Cancel races durable publication -> current-epoch suppression, bounded owned teardown and recovery checks; preserve a complete valid generation without attaching to a dismissed launch.
- Export remapping loses first-party proof -> exact destination/hash/marker bindings plus negative copy/remap/alteration tests, not global exemptions.
- Open dependencies invalidate package acceptance -> wait for merged PR 122/123 at the integration boundary; do not claim online support or refresh pins against unmerged/stale bytes.
- Neutral station fixture mistaken for real device approval -> label the boundary explicitly in documentation and reports and keep private installer/hardware results separate.

## Migration Plan

Land additively after plan approval. First complete native help and packaged close behavior, then enroll the reviewed final artifacts and Desktop/station contract, then explicit Desktop-native export. Finish with actual package acceptance and CI enrollment. Existing declarations without help and all non-prerequisite consumers remain compatible. Older hosts/unsupported targets still refuse opting-in delivery rather than silently dropping the prerequisite.

Rollback removes affected capability/target enrollment and preserves shared stores, journals and ordinary app startup. Never roll back by deleting user data, accepting an unchecked store or restoring a persisted success shortcut. This change intentionally supersedes only packaged hide-without-cancel; panel behavior and the layout delivered by PR 123 remain intact.
