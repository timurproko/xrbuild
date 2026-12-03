# User-supplied prerequisites in packages

This is the **foundation contract**, not a released native first-run consumer. Real hosts do not yet advertise `user-prerequisite-v1`; opting-in packages refuse with update guidance. Ordinary packages and author setup are unchanged. No plugin code is imported to resolve metadata.

## Declaration

A version-two `handMesh.packagePolicy` may contain one `prerequisite`. This is separate from delivery graph node kinds and from author setup scripts:

```json
{
  "version": 1,
  "id": "surface-data",
  "store": { "knownFolder": "localAppData", "child": "SurfaceData", "schema": "surface-store", "version": 1, "compatibility": "cpu-one" },
  "texts": { "title": "Install prerequisites", "status": "Choose a local archive. It stays on this computer.", "fileLabel": "Surface archive", "chooseLabel": "Choose file…" },
  "accept": [".zip"],
  "check": { "version": 1, "program": "engine/tool.exe", "cwd": "engine", "args": ["--check", { "capability": "user-store" }] },
  "install": { "version": 1, "program": "engine/tool.exe", "cwd": "engine", "args": ["--convert", { "capability": "input-file" }, { "capability": "user-store" }, { "capability": "scratch" }] },
  "limits": { "archiveBytes": 268435456, "memoryBytes": 536870912, "scratchBytes": 805306368, "storeBytes": 134217728, "checkMs": 30000, "installMs": 120000 }
}
```

All fields are required; unknown fields/versions fail. Omission retains legacy behavior. A declaration is at most 64 KiB. IDs are 1–128 ASCII alphanumeric/underscore/hyphen characters, starting alphanumeric. The store child is one safe segment, resolved directly beneath the app runtime user's Windows LocalAppData known folder, independent of app identity. No arbitrary roots, path expansion, app subfolder or fallback is admitted. Schema versions are positive integers through 65535; compatibility is an opaque exact identity, not a version range. Conflicting claims for the same store must refuse.

Text limits are title 80, status 240, file label 160 and chooser label 80 characters. Plain text only: no controls, markup, URLs, path expansion or author paths. Plugins supply text/filter data, never CSS, markup or actions. Accept is 1–8 distinct lowercase extensions of 1–16 alphanumeric characters; it is only a chooser hint. Inspect actual input bytes.

Check/install each have at most 16 arguments. Literal/package file/directory arguments follow the existing package launch rules. Program, cwd and all package operands must be members of the selected approved CPU payload. Capability operands may have a separate switch `flag`; the host maps capabilities, never interpolated browser paths. `user-store` is read-only. Check receives only that capability; install additionally receives a read-only `input-file` and writable `scratch` candidate root, each once. The converter must never write the live store.

Limits are positive safe integers, no larger than the example's ceilings; plugins may lower them. Actual enforcement requires the future native runner: parsing integers is not a sandbox. No ambient interpreter, compiler, shell or executable search is allowed.

## Local operation protocol v1

The host supplies an operation request `{version:1,id,operation,capabilities,snapshot?}` over private inherited IPC. `operation` is `check` or `install`; IDs/tokens are fresh opaque safe identifiers. Grants have `{kind,token,access}`: user-store/input-file use `read`; scratch uses `candidate`. Tokens must match the host-owned grant set for that operation. Check includes the host's immutable `snapshot` identity. An app page cannot mint a grant, send a path or invoke a general process API. Pure validators compare against a trusted host context; they do not themselves create native handle authority.

Progress: `{version:1,id,type:"progress",step,percent?}`, where step is `checking`, `converting` or `validating`, and percent is an integer 0–100. Progress never renews a deadline. Result: `{version:1,id,type:"result",state,...}`. Check states are `available`, `missing`, `invalid`, `incompatible`, `cancelled`, `failed`; install states are `candidate`, `cancelled`, `failed`. An install candidate or exit zero is **not** availability: always perform a fresh compatible check. Non-available results may include a bounded code: `permission`, `format`, `integrity`, `compatibility`, `limit`, `interrupted`, `internal`. Arbitrary child text/paths are not view messages.

An available check includes `store:{schema,version,compatibility}`, the exact request `snapshot`, and `files:[{file,bytes,sha256}]`. Inventory paths are safe contained relative names, case-insensitively unique with no file/ancestor collision, at most 4096 files and at most the store byte ceiling. Evidence must describe the immutable bytes actually domain-validated, not filenames later reopened unchecked. The host must enforce exact membership, regular unlinked files, safe ancestors, byte counts/hashes and domain/schema validation; protocol parsing cannot prove filesystem integrity or legal rights.

Requests/progress/non-available results are at most 8 KiB; the aggregate incoming transcript including inventory is at most 1 MiB. Retained diagnostics must stay within 64 KiB. Exactly one terminal result is allowed. Cancel is `{version:1,id,type:"cancel"}` bound to the operation. Current pure transcript tests are not evidence of cancellation or native containment.

The future runner must use current-user/store locking, recheck after lock acquisition, bounded conversion in owned scratch, checked candidate validation, atomic publication/rollback and interrupted-publication recovery outside the exact store root. It must stop its owned process tree and clean owned scratch on Cancel or app exit. Consumers must read pinned verified snapshots, or independently revalidate the exact snapshots they consume. A persisted success bit never skips checks.

## Shared view and adapters

`openMeshSetup({owner,label,document?})` remains the authoring entry. It uses `panelSetupAdapter` and the single `openSetupView` renderer. The dialog template is byte-identical to the prior authored template; existing CSS is not changed. The panel retains its upload, consent, refresh/reinstall, job polling and authoring recovery text.

`openPackagedSetup({prerequisite,bridge,document?})` uses that same renderer. A trusted host supplies the bridge only to its own dialog, never to app content. Bridge operations are `choose()` (an opaque token, basename and size, or null), `install(token,onProgress)` (bounded step/percent updates; returns the host-normalized available/cancelled/failed state after fresh validation), `cancel()` and `hide({running,done})`. Raw errors/logs are not surfaced. This interface currently has in-memory fixture coverage, **not production native IPC**.

The packaged Done state hides the whole file row. Cancel requests cancellation; X/Escape only hide and notify the host, which must suppress attachment for this launch and keep hidden work owned. Hiding disconnects view observers and Copy listeners; the adapter owns job lifetime independently of the removed DOM. No extra dialog or action is introduced.

`buildPrerequisiteResources` bundles the same renderer/helper dependency closure and the actual design-system, panel-layout and Hands CSS in cascade order. Only non-rendering comments are removed from CSS; no style declarations, class names or spacing are rewritten. The host must apply the app's chosen theme and use the same available fonts; no network font request is introduced by this bundle.

## Checked delivery and capability refusal

The selected CPU inventory must include both declared tools and every package operand; existence elsewhere in the author runtime does not qualify. The generated mesh manifest freezes the prerequisite and resource hashes. The host configuration points to the same `prerequisites/index.html`; resources are inventoried under `runtime/prerequisites/` before target work. Both Embed values retain identical prerequisite bytes. Native export contexts refuse the unsupported prerequisite consumer instead of dropping it.

A host capability sidecar uses `{version:1,capabilities:["user-prerequisite-v1"],files,resources}`. `files` must bind exact SHA-256 for `xrb-host.exe` and `mesh-supervisor.exe`; `resources` binds the exact shared bundle hashes. This is only consistency metadata, not proof that arbitrary binaries implement a consumer. The core's audited native artifact registry is intentionally **empty** in this foundation: missing, forged, stale and even internally consistent unapproved metadata all refuse. There is no environment switch or plugin flag to grant support. A later native implementation must establish reviewed build/artifact provenance before enrolling support.

A target additionally needs `prerequisites:{version:1}`, the built-tree contract and a final-artifact reconstruction adapter; source-requiring targets remain unsupported. This alone grants no host capability. Current Desktop and station integrations do not advertise this contract. Tests compose lower-level checked staging and artifact readback without installing a fake capable native host or bypassing the production Build gate.

Internal class/style/event identifiers in the unchanged shared source are not visible branding. Their admission is a first-party resolver capability bound to the exact core bundle, staged root, fixed destinations, SHA-256 and exact marker occurrence count/digest. `AUDITED_SETUP_RESOURCES` records the reviewed bytes. A view/helper/style change requires a fresh deliberate review of visible text and every marker occurrence before updating those pins; a build never auto-approves new bytes. The plugin cannot mint or serialize the authority. Copied/remapped resources and added branding still fail; no author-path, credential, unsafe-name, integrity or source-export gate is waived.

Final reconciliation requires every resource/tool/configuration hash and preserves host-relative mesh/view/supervisor paths under a common installed host root. Missing, changed, extra or incorrectly mapped entries block publication. Plain notices and explicit distribution approval remain required; checksums do not grant rights.

## Native capability transport

The native runner uses a private inherited stdin/stdout pair. Each message is a little-endian uint32 byte count followed by UTF-8 JSON, never a command shell. Only handles in the explicit inherited-handle list enter a low-privilege AppContainer process, already assigned to a kill-on-close, finite-memory Job Object before it resumes. Child process creation is denied. A random operation profile has read/execute-only filesystem grants; no writable temp directory or live-store path is granted. Containment failure has no unrestricted fallback.

The version-one request/progress/result envelope above is unchanged. Launch capability arguments are opaque tokens, not paths. A separate bounded broker subprotocol carries data beneath those grants: `{version:1,id,type:"broker",token,action,...}`. `list` on user-store returns its exact host snapshot inventory. `read` accepts a file name for user-store (none for input-file), an offset and a byte count of at most 4096; a broker-result returns lowercase hexadecimal `data`. `append` accepts a safe candidate `file` and at most 4096 bytes of hexadecimal `data` under the scratch token. Replies contain version/id/type `broker-result` and the requested files/data/accepted byte count. No overwrite, seek, sparse file, arbitrary open, shell or general process operation exists.

Broker payload traffic is separately bounded by granted byte ceilings; it is not tool diagnostics. Candidate bytes and file counts are checked before accepting writes, and read traffic is finite. The host materializes candidate files only after the operation returns a candidate; exit zero alone is never availability. Control frames retain the ordinary 8 KiB/1 MiB bounds and normalized error codes. Deadlines are monotonic, progress does not renew them, and cancellation/app exit terminate owned work, including blocked IPC. New plugin adapters must implement this transport; a pre-existing pathname-based converter CLI is not implicitly compatible.

## Native store transactions

Native checks and installs resolve the runtime user's known-folder child and use a SID-scoped cross-session mutex keyed by the canonical destination, not app identity or compatibility. Waiting is cancellable and belongs on a worker. Checks capture bounded readonly snapshots through pinned non-reparse ancestors, rejecting hardlinks and unsafe/excess/extra entries, and compare the domain check's compatible evidence against those exact bytes. A consumer must pin/check its own exact snapshots or consume the checked bytes; an availability flag never authorizes unchecked later opens.

A reserved sibling transaction directory holds the store claim, bounded operation records, completed candidate evidence and `next`/`previous`, never metadata inside the exact store. Before each operation the host records its unique work directory; after a crash, recovery owns that recorded scratch and its sandbox profile. Files and completion records are flushed before same-volume renames. A complete valid `next` is recovered even when `previous` is corrupt. An incomplete candidate falls back to a checked previous generation, or fresh repair when none is valid.

Cleanup recognizes previously validated inventory names without requiring tampered retired bytes to pass domain validation again. Unknown retired files are retained outside the live store rather than deleted. Reparse/link or conflicting-ownership failures refuse safely. Current valid bytes can be reused even when obsolete cleanup must be retried. These are local-filesystem process-crash guarantees, not recovery of arbitrary disk damage. Portable packages and build reports contain no user-store snapshots, archive choices or user-data digests.

## Native dialog ownership

The host uses a separate modeless local CEF surface for the existing shared view, not an app frame and not another authored dialog. Its private request context serves only hash-checked pinned resource bytes. Navigation/popups/foreign subresources are denied, and the installer binding is created only for the enrolled browser's owning main frame. Native messages must match that browser, frame, origin and random dialog epoch. Application host info never receives the binding.

Choose file uses the OS picker on its own thread; it neither disables the application nor uploads data. Only local fixed/removable/optical input is admitted, then read into a finite readonly snapshot. The bridge returns a dialog-scoped token, basename and size, never a path. Replacement and close revoke selections. Install progress/results use the foundation adapter unchanged. Cancel and X/Escape remain distinct; hiding disconnects view observers while native work remains owned elsewhere. Done hides the entire file row. Closing a picker pumps owner-window messages instead of deadlocking its UI thread.

The native dialog fixture drives the actual OS filename control and shared view for success, cancellation, X/Escape, navigation refusal and blocked foreign fetches. The existing browser geometry/template/style regression remains independent. Neither fixture claims actual station installation or private converter adoption.

## Nonblocking native lifecycle and processor acknowledgement

The host creates a background lifecycle only for a declared packaged prerequisite. Application/browser/provider/skeleton startup does not join that lifecycle. The existing authenticated local mesh gateway remains responsive with skeleton-only responses while the optional consumer waits; provisioning time spends neither runtime verification nor processor preparation budgets. There is at most one setup dialog per launch, no persistent dismissal flag, and a valid compatible store produces no prompt.

Cancel cancels owned conversion and suppresses this launch's mesh; X/Escape suppress attachment but do not cancel bounded hidden work. Hidden completion can be reused by the next compatible launch. Stop retires the consumer epoch, cancels owned work and ignores late completion. Visible success cannot attach merely because a converter exited: the preparation worker freshly checks the published store again after runtime verification and fences the result against stop/dismissal.

For declared prerequisites only, the normal processor `start` message adds a private `prerequisite` object: `{version:1,snapshot,store:{schema,version,compatibility},inventorySha256}`. The processor must independently capture and domain-validate its exact immutable consumed snapshots, compute the same inventory commitment, and echo that object in `ready` only after a match. The commitment is SHA-256 of compact UTF-8 JSON inventory sorted by safe ASCII file path, with object keys sorted lexicographically (`bytes`, `file`, `sha256`). It fits the existing bounded mesh control frame even at 4096 files. An absent/mismatched acknowledgement disables mesh, not skeleton input. No store path, snapshot evidence or commitment is sent to app pages or written into packages/reports. Ordinary processors without a prerequisite keep their existing handshake.

## Acceptance boundary and CI

The neutral `surface` fixture crosses declaration parsing, both adapters, checked staging and relocated Desktop/artifact readback; a station-contract fixture checks the same inventory under a relocated host root. Neither is an actual installed native application. The original dialog template has a pinned pre-refactor hash; real browser checks compare exact computed styles/geometry for light/dark and narrow/wide layouts, exercise file selection, Done, error/Copy, Cancel and X/Escape, and assert no HTTP upload from the packaged adapter. No existing stylesheet is edited.

| Case | Foundation coverage | Required native follow-up |
| --- | --- | --- |
| Missing, valid, invalid or incompatible store | Bounded check transcripts and immutable-snapshot evidence shape | Real exact inventory/domain validation and startup check |
| Cancelled install | Adapter cancellation/result and same-dialog retry | Owned process-tree termination, scratch cleanup and skeleton-only launch |
| Corner X or Escape | Actual shared view hides without calling Cancel | Launch attachment suppression while hidden owned work drains |
| Compatible second app | Stable app-independent store identity in frozen metadata | Actual cross-app reuse without prompting and concurrent-install locking |
| Tampered store | Invalid/incompatible evidence rejection; package/tool/resource tampering refusal | Destination-store byte/reparse/hardlink checks and pinned consumer snapshots |
| App close, crash, permissions or interrupted publication | Protocol failure states only | Native ownership/recovery and nonblocking input behavior |
| Desktop, station and both Embed modes | Identical checked closure and final-artifact paths/hashes | Actual native dialog hosting, station install and authenticated published-page admission |

The `Public build targets and leak gates` CI job runs the focused foundation tests with an existing isolated browser even on draft PRs. All new `.test.ts` files also enter the normal control-panel suite. Explicit `CI` dispatch on the implementation branch runs `pnpm -r --no-bail --if-present test` (including complete control-panel and desktop-package suites), plus the native lane's `pnpm host --workspace=.artifacts/native-ci --core-only --tests`. Draft PR CI normally skips broad Node/native lanes; skipped/pending jobs are not passing evidence. Report the exact dispatched head and run, without waiting to hand off.

Native first-run execution, user-store filesystem enforcement, real local picking and published-content bridge admission remain parts 2 and 3. Actual authorized archive conversion, different-account isolation, read-only relocation and station/hardware acceptance require separate measurements; there is no claim of those results here.

No archive choice, original/converted user data, data digests, author receipt or provisioning result is a package build input or portable report field. Tool/code hashes and ordinary redistribution/notice checks remain required. Notices stay plain files: no extra licence dialog, prompt, banner or notice message.
