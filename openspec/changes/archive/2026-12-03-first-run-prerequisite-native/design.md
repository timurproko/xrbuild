# Design

## Context

See proposal.md for motivation and specs/packaged-prerequisites/spec.md for observable requirements. Baseline is the merged foundation at `fdfe8e4`, including its archived design and `docs/user-prerequisites.md`.

Observed implementation:

- The foundation freezes the declaration and inventoried resources/tools; `user-prerequisite.ts` validates bounded transcripts but does not confer native filesystem authority.
- `packaged-setup.js` already consumes a choose/install/cancel/hide bridge and the same `mesh-setup-view.js` renderer as the panel. Its template and stylesheet pins are reviewed resources, not material to rewrite.
- `main.cpp` starts a frozen `PackagedMesh` only for local packaged content. `PackagedMesh` has asynchronous runtime verification and a separate five-minute verification allowance, then processor preparation. Provider startup and skeleton delivery are independently owned.
- The CEF app injects ordinary host information into app main frames. Installer authority cannot be added to that general app surface.
- `prerequisite-support.ts` has an intentionally empty audited native artifact registry; Desktop/station target activation and real first-run acceptance have not shipped. A matching sidecar alone is not authority.
- Native host sources/tests are explicitly listed in `native/host/CMakeLists.txt`. `ci.yml` dispatch runs the complete Node suites and the native host lane; automatic draft checks do not run those broad lanes.

## Goals / Non-Goals

**Goals:** implement the native optional consumer, not a mock HTTP upload; make operation authority enforceable by the OS and broker; pin exact store bytes through validation/consumption; recover every process-crash publication boundary; keep setup and lock waits off app/input threads; reuse one local dialog implementation across platform roles.

**Non-goals:** changing the existing dialog template/CSS, author install/refresh/reinstall, mesh CPU policy, provider acquisition/leases, preparation or runtime-verification budgets; private converter adoption; published-page authentication; target packager migration; source export; broad host renaming/ABI/cache recipes; station/device acceptance; actual proprietary-data or different-account certification. No user-data digests, files or provisioning results become portable build inputs.

## Decisions

### 1. Isolate runner, store, dialog and lifecycle ownership

Add focused native modules under `native/host/src/`, with a CEF-free runner/store/lifecycle test entry under `native/prerequisite-tests/`. Keep CEF glue thin and scoped to the trusted dialog. Lifetime ownership belongs to the host, never to the rendered DOM or an app page.

The native parser must repeat strict validation of consumed frozen metadata and tool/resource membership before execution. Share fixture transcripts with the foundation contract to prevent accidental drift. Recheck installed tool bytes and safe paths before launch; prevent executable/DLL-search substitution by verified installed inventory, pinned handles where supported and a closed search environment. A tool not implementing the new operation/handle contract fails explicitly rather than falling back to a shell or its legacy CLI.

Alternative rejected: implementing transport in the app WebSocket or assuming the declaration parser and a successful child exit already enforce the contract.

### 2. Enforce containment and disk bounds rather than merely polling them

Launch the fixed package-relative executable suspended, with an explicit executable path/cwd, no shell, a minimal environment, explicit inherited-handle allowlist, and a kill-on-close Job Object before resuming. Use an operation-scoped AppContainer/restricted execution identity with no network capability and no ambient user-store/profile write grants. The identity runs on behalf of the runtime Windows user, never an installer/operator profile. Grant only the verified executable/runtime closure read/execute access and the private IPC/readonly input snapshot handles needed for the operation. Containment setup failure is a bounded optional-feature failure, not an unrestricted fallback.

Keep the foundation's version-one request/progress/result/cancel envelopes. Document a native capability transport underneath them: random operation/grant tokens map only to host-owned readonly archive/store snapshots and a brokered candidate sink. Broker requests use a separate bounded private channel; no browser can issue them. Candidate creation/writes are host-mediated, validated as safe relative names and rejected before allocation/write once byte/count limits would be exceeded. The worker receives no arbitrary writable directory or live-store handle. This makes scratch/store byte ceilings enforceable, unlike a periodic directory-size monitor. Temp/output data also uses the broker; the worker cannot spill into a user temp directory. This is a new generic adapter obligation, not compatibility inferred from an existing converter's pathname CLI.

Enforce the existing ceilings and any lower declaration values: archive 256 MiB, job memory 512 MiB, scratch 768 MiB, candidate/store 128 MiB, check 30 s, install 120 s, 4096 candidate/store inventory files, 32,768 runtime capsule files, 8 KiB ordinary frames, 1 MiB incoming transcript and 64 KiB retained diagnostics. Account for all owned candidate/temp files, reject sparse/preallocation escape and checked-arithmetic overflow. Job memory covers the tree; no breakaway child may escape. All blocking pipe I/O is cancellable and all deadlines are monotonic; progress never extends them. Host snapshot buffers are separately bounded by the store ceiling.

Cancel sends the operation-bound cancel frame, allows only a short bounded cooperative drain, then terminates the whole job and verifies no descendants remain. Unexpected EOF, duplicate terminal frames, protocol errors, timeout and app exit use the same ownership cleanup path. Kill-on-close handles abrupt host death; the next owner removes only identified abandoned scratch. Raw tool output and paths never become view messages.

Alternative rejected: a Job Object alone (it is not a filesystem sandbox or disk quota), token strings without native authority, directory polling as a hard bound, or handing a writable live-store path to a converter.

### 3. Exact snapshots and one per-user cross-app lock

Resolve LocalAppData with the known-folder API for the runtime user and append the declaration's one safe child segment. No environment override or installation/workspace fallback exists in production. Test-root injection is compiled only into the native test binary and points to task-owned disposable output.

Key the current-user, cross-session mutex by SID and canonical case-insensitive store destination, not app ID or compatibility. Apply a current-user ACL and verify lock ownership; conflicting schemas therefore cannot evade serialization through different lock names. Store claims/recovery records outside the exact root bind schema/version/compatibility, with bounded integrity/ownership checks and no archive selection or source-data logs.

After lock acquisition, recover first and recheck availability before any conversion. Read each safe regular single-link file into bounded readonly snapshots, retaining identity and hash evidence; reject reparse ancestors, aliases, collisions, extra entries and unsafe file/ancestor substitutions using handle-anchored traversal. Do not rely on a path inspection followed by an unchecked open. Invoke the declared domain checker against those exact snapshot capabilities and require its complete compatible inventory and snapshot ID to match host evidence exactly. Check success or file presence alone never suffices.

Release the lock when snapshots have been captured/validated and the publication decision has finished. The consuming processor must receive those verified snapshots through the generic capability transport or independently read, pin and domain-validate its own exact snapshots before processing; it cannot reopen unchecked filenames based on the earlier available bit. Extending the normal processor handshake, if needed, is additive and prerequisite-specific; legacy processors without a declaration retain their existing handshake.

Alternative rejected: a persisted success receipt, app-scoped mutex, exclusive locks held for the whole application session, or forcing a second compatible app to import the archive again.

### 4. Journaled publication and recovery prefer a valid completed new generation

Use one reserved, ownership-checked sibling transaction location under the same known-folder parent/volume, outside the exact store root. It contains bounded metadata and `next`/`previous` plus uniquely owned work directories; no lock, journal or log is placed inside the exact store. Bind ownership to store identity and fresh transaction ID; never recursively delete an unrecognized location or follow a reparse point during cleanup.

Under the store mutex:

1. Convert into owned broker scratch and check the complete candidate using the same snapshot/domain validation as a live store.
2. Close/drain the worker, flush candidate files and a complete transaction record before making the candidate eligible for publication.
3. Rename a recognized existing live generation to `previous`, preserving it; rename complete checked `next` into the live name on the same volume. No partly copied generation appears at the live root.
4. Check the installed snapshot, durably record publication completion, and retire only owned obsolete data after a valid live generation exists. Permission/sharing failures retain recovery state and return bounded status; no manual path-deletion guidance is required for recognized interrupted state.

Recovery always holds the same mutex and freshly validates bytes, not just a journal phase. Prefer a complete valid `next` when live publication was interrupted, even if `previous` is corrupt. If the new generation is incomplete/invalid, retain or restore a valid live/previous generation. If no generation is valid, clean only recognized owned incomplete work and allow a fresh repair; validating corrupt retired data is not a prerequisite for installing a valid replacement. Unknown files/ownership conflicts are retained and refused safely instead of destroyed. A valid live store wins over obsolete cleanup; sharing failures can be retried on the next launch without losing the only good generation.

Owned operation cleanup has a separate capsule budget covering all 32,768 admitted runtime files, every possible parent allowed by their 240-byte paths, the tools directory and the bounded profile marker. Check and Install retry recover these independently of the 4,096-file exact-store verifier, retaining all link/ownership protections. Inject process death before/after every metadata flush and rename, including a crash with a corrupt previous store and a complete new store. These are process-crash guarantees on supported local Windows filesystems, not a promise to repair arbitrary disk corruption or storage hardware that ignores flushes.

Alternative rejected: two renames with in-memory rollback only, deleting old data before a complete candidate exists, or refusing all recovery because the retired generation no longer validates.

### 5. Dedicated trusted dialog and native local chooser

Create a separate host-owned local CEF browser surface loading only the inventoried `prerequisites/index.html` bundle. Reuse its actual renderer/adapters and CSS in their existing cascade order; do not author another dialog, background style or recovery banner. Apply the app's selected theme and existing available fonts. Package-visible title/status/details/error/accessibility text comes only from validated declaration text and neutral host status codes. Required notices stay plain files.

Expose the packaged bridge only to that browser's current owning main frame and local resource origin, fenced by browser/frame identity and a fresh dialog epoch. Revoke it on navigation, browser close and owner shutdown. Deny popups, remote navigation/subresources and arbitrary downloads; app content and foreign frames never inherit these grants. This does not grant mesh authentication to a web-published page.

Use the Windows local file picker as an owned asynchronous operation so it does not stop app/input processing. Derive its sole descriptive filter from the plugin's accepted extensions, such as ZIP archive (*.zip), with no All files option. Start in the runtime user's accessible Downloads, falling back only to Documents; if both fail, refuse rather than defaulting to install/scratch/cwd. Seed the explicit directory on each open so Windows' last-visited-folder restoration cannot override it. Cancellation returns null without an error dialog and retains any prior native token and byte snapshot, just as the unchanged view retains its prior selection. Open and inspect the chosen regular file natively, enforce archive size before install, pin or copy its exact bounded readonly bytes, and return only token/basename/size. Tokens are scoped to this dialog/operation, revoked on successful replacement/close and cannot be guessed, replayed by another app frame or exchanged for paths.

The existing install call receives normalized progress/result state after candidate publication and a fresh compatible check. Cancel remains enabled and X/Escape remain responsive during check/install/lock wait. X/Escape notify hide, detach observers and suppress attachment but do not cancel hidden work. Done uses the existing adapter's whole-file-row hiding. Retain the panel adapter unchanged. Resource source changes, if genuinely required for bridge wiring, require the existing exact-byte visible-text/marker review; never refresh audit hashes automatically to suppress a gate.

Alternative rejected: injecting installer methods into ordinary host info, HTTP file upload, reusing an app frame, or a target-specific restyled dialog.

### 6. Optional lifecycle is independent of skeleton startup

Add a host-owned lifecycle with operation IDs and consumer epochs. Keep all check/recovery/lock wait/install work on owned workers. Main-loop updates are short queued state changes; application browser creation, provider acquisition, frame delivery and skeleton interaction never wait for them.

| State/event | Result |
| --- | --- |
| No declaration | Existing packaged mesh/authoring path unchanged |
| Startup checking | App and skeleton continue; no premature processor preparation |
| Compatible available snapshot | No dialog; start the optional processor only through the current epoch |
| Missing/invalid/incompatible/permission failure | At most one existing optional setup dialog this launch; skeleton remains available |
| Visible install succeeds | Freshly check published snapshot, show Done and attach only if unsuppressed/current |
| Cancel | Stop owned job, revoke tokens, keep this launch skeleton-only; allow existing same-dialog retry without another prompt |
| X/Escape | Hide promptly, suppress this launch's attachment permanently, drain bounded host-owned work |
| App stop/exit or replaced epoch | Revoke/stop owned work; ignore all stale completions |
| Later app launch | Recheck; no prompt if valid, otherwise ask again; no permanent-dismissal setting |

Do not extend processor preparation to include provisioning or spend the existing runtime-verification allowance on user interaction. Cross-app waiting is cancellable and background-only. A second app discovering a store completed by another installer rechecks and can consume it; it does not present another archive chooser once availability is established.

The native implementation is shared across Desktop/station host roles. Embed does not alter store identity, resource closure or setup state; existing local-only mesh admission stays intact until part 3 supplies authenticated published-content admission.

## File ownership and delivery boundaries

- New prerequisite source/test modules, narrow host/CEF/mesh hooks and `docs/user-prerequisites.md` belong to this task.
- **Shared edit required:** `native/host/CMakeLists.txt` needs additive sources, libraries and test targets. Coordinate that small hunk with PR 118; do not change its compiler/linker portability policy, cache version, managed output verifier or recipe files. Do not edit `host-build.ts`, `host-artifacts.ts` or PR 117's `plugin-manager.ts`/settings-admission tests.
- A dedicated fixture test entry and minimal `.github/workflows/ci.yml` native-lane invocation can run the new native harness without changing managed host test enumeration. Do not add a competing build recipe.
- Do not enroll an arbitrary host hash, forge a capable target or weaken the empty audited-host registry to make a fixture Build pass. Native implementation coverage and real artifact/target release admission are distinct. Part 3 owns audited production artifact enrollment and common Desktop/station target acceptance; complete neutral native identity is an additional producer dependency. Until those land, affected production Build paths continue to refuse unsupported delivery.
- The neutral native fixture exercises the real implementation through explicit test entrypoints and checked local resources, not by adding a production bypass. Neither this test nor a contract station fixture proves actual station installation, hardware, a second Windows account or private converter adoption.

## Verification

After approval, each outcome carries targeted native tests. Disposable native test state, proof images and logs use the crew task output folder, never a real LocalAppData store or another task's checkout. Existing browser shared-view tests retain template/style/geometry checks in light/dark and narrow/wide layouts; new native browser checks prove actual bridge/picker ownership, Cancel/X/Escape responsiveness, local-only data flow and Done row hiding. Stop every started host/server/worker before reporting.

The neutral fixture must cover real process memory/output/time/disk enforcement, denied ambient writes/network, descendant cleanup, missing/valid/invalid/incompatible stores, permissions, tampering and snapshot replacement, cancellation, X/Escape, app close/crash, second-app reuse and two processes installing together. Publication tests kill at each phase and prove automatic recovery of a complete new generation when retired data is invalid, as well as rollback and fresh repair when none is valid. Add no-Hand/disabled/absent-declaration and authoring regressions.

Local commands stay targeted: the dedicated native prerequisite executable, rebuilt host tests as appropriate, focused existing setup/browser/packaged-mesh/package regression files, name guard and strict OpenSpec/body validation. Per the brief's final Rules and shared delivery skill, do not run the full control-panel/Desktop suites locally; submit the existing explicit `CI` workflow on the exact pushed implementation ref. Its Node lane runs `pnpm -r --no-bail --if-present test` (including complete control-panel/Desktop suites), and its native lane runs `pnpm host --workspace=.artifacts/native-ci --core-only --tests` plus the new focused prerequisite harness. Record dispatch head/run and report immediately, without claiming pending/skipped jobs passed or waiting for CI. Planning publication runs only plan/name/spec/body checks; it does not claim native results.

## Risks / Trade-offs

- AppContainer/broker containment and executable loading are more work than a subprocess wrapper -> prove negative filesystem/network/handle tests before exposing the capability; refuse unsupported hosts rather than downgrade containment.
- Plugin adapters currently use a different local CLI -> publish exact native framing/handle/sink obligations and leave private adoption to its owner; no fallback interpreting exit zero as success.
- Windows sharing or crash boundaries strand a good generation -> mutex-fenced journal, flushed complete candidate, independent validation of next/live/previous and phase-by-phase process-death tests.
- Schema-conflicting apps might overwrite one another -> lock canonical destination independently of compatibility and reject conflicting claims before publication.
- Native dialog lifetime races processor startup -> operation IDs, dialog epochs and consumer epochs; hide permanently suppresses current-launch attachment and exit owns all worker cleanup.
- Part-two tests mistaken for an end-user release -> keep artifact/target refusal and document unmeasured part-three, neutral-artifact, private-adapter and hardware dependencies explicitly.

## Migration Plan

Land additively after plan approval; absent declarations and authoring keep their current behavior. No archive/model/store migration runs during Build, and no existing author data is moved. Plugins opt in only after implementing the agreed native protocol and passing their own domain tests. Production package admission remains fail-closed until audited artifacts and supported target integration exist. Rollback disables the optional consumer/declaration, preserves shared stores and transaction recovery data, and never restores an unchecked success flag or deletes user data.
