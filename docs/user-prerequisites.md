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

`openMeshSetup({owner,label,document?})` remains the authoring entry. It uses `panelSetupAdapter` and the single `openSetupView` renderer. File-required plans place Choose file, the shrinking/ellipsised filename and right-aligned Install on one vertically centred row; cancellable panel jobs replace Install with Cancel there. Packaged first-run adapters declare `canCancel: false`: Install stays visible and disabled while running, Cancel stays hidden and focus moves to X. No-file plans keep their bottom-right actions. Button classes/sizes, details dimensions and unrelated styles stay unchanged. The file caption reuses Desktop setup's blocked error-line typography without error colouring, and `xrb-stack` supplies the same surrounding dialog gaps instead of an extra file-section margin/private gap. Retryable failures keep the standard error-circle while enabling the picker and Install; choosing a file restores idle, and Install starts the spinner. The panel retains its upload, consent, refresh/reinstall, job polling and authoring recovery text.

Both declaration paths may supply one optional `helpLink: { text: "Download here", url: "https://example.org/models" }`: at the prerequisite top level for packaged metadata, or within author `plan().input`. It must have exactly those two fields, 1–40 plain-text caption characters and an absolute HTTPS URL of at most 2048 characters. Parsing rejects credentials, malformed/relative URLs, other schemes, raw whitespace/controls/backslashes, malformed escapes and encoded controls. Omission adds no separator, link or focus target. The shared label line renders the plugin's label, a shared separator dot and the caption using identical caption typography and existing link colouring/underline; the validated URL is the hover title, and no other text is linked.

Help activation calls adapter `openHelp()` without a URL operand. The panel posts only its setup owner to `/api/hands/postprocessing/setup-help`; the server re-resolves that plugin's validated declaration and invokes the system URL handler. The packaged bridge must implement `openHelp()` by reading the trusted host declaration, never accepting a renderer target or exposing the operation to app pages. There is no navigation-capable href, window.open or navigation fallback; pointer and Enter activation leave the dialog/file/job state intact. The native parser/bridge hook is coordinated with the separate native first-run work and is not certified by browser fixture coverage.

`openPackagedSetup({prerequisite,bridge,document?})` uses that same renderer. A trusted host supplies the bridge only to its own dialog, never to app content. Bridge operations are `choose()` (an opaque token, basename and size, or null), `install(token,onProgress)` (bounded step/percent updates; returns the host-normalized available/cancelled/failed state after fresh validation), `cancel()` and `hide({running,done})`. Raw errors/logs are not surfaced. This interface currently has in-memory fixture coverage, **not production native IPC**.

The packaged Done state hides the whole file row. Panel Cancel requests cancellation; first-run exposes no Cancel. X/Escape only hide and call the adapter's `hide({running,done})`, which forwards to the host without cancelling. The native contract owns hidden conversion, launch-attachment suppression, bounded work and recoverable publication; quitting the app must terminate its owned process tree and clean or recover owned scratch/store state. The view itself neither runs teardown nor claims a successful conversion. Hiding disconnects view observers and Copy listeners; the adapter owns job lifetime independently of the removed DOM. No extra dialog or action is introduced.

`buildPrerequisiteResources` bundles the same renderer/helper dependency closure and the actual design-system, panel-layout and Hands CSS in cascade order. Only non-rendering comments are removed from CSS; no style declarations, class names or spacing are rewritten. The host must apply the app's chosen theme and use the same available fonts; no network font request is introduced by this bundle.

## Checked delivery and capability refusal

The selected CPU inventory must include both declared tools and every package operand; existence elsewhere in the author runtime does not qualify. The generated mesh manifest freezes the prerequisite and resource hashes. The host configuration points to the same `prerequisites/index.html`; resources are inventoried under `runtime/prerequisites/` before target work. Both Embed values retain identical prerequisite bytes. Native export contexts refuse the unsupported prerequisite consumer instead of dropping it.

A host capability sidecar uses `{version:1,capabilities:["user-prerequisite-v1"],files,resources}`. `files` must bind exact SHA-256 for `xrb-host.exe` and `mesh-supervisor.exe`; `resources` binds the exact shared bundle hashes. This is only consistency metadata, not proof that arbitrary binaries implement a consumer. The core's audited native artifact registry is intentionally **empty** in this foundation: missing, forged, stale and even internally consistent unapproved metadata all refuse. There is no environment switch or plugin flag to grant support. A later native implementation must establish reviewed build/artifact provenance before enrolling support.

A target additionally needs `prerequisites:{version:1}`, the built-tree contract and a final-artifact reconstruction adapter; source-requiring targets remain unsupported. This alone grants no host capability. Current Desktop and station integrations do not advertise this contract. Tests compose lower-level checked staging and artifact readback without installing a fake capable native host or bypassing the production Build gate.

Internal class/style/event identifiers in the unchanged shared source are not visible branding. Their admission is a first-party resolver capability bound to the exact core bundle, staged root, fixed destinations, SHA-256 and exact marker occurrence count/digest. `AUDITED_SETUP_RESOURCES` records the reviewed bytes. A view/helper/style change requires a fresh deliberate review of visible text and every marker occurrence before updating those pins; a build never auto-approves new bytes. The plugin cannot mint or serialize the authority. Copied/remapped resources and added branding still fail; no author-path, credential, unsafe-name, integrity or source-export gate is waived.

Final reconciliation requires every resource/tool/configuration hash and preserves host-relative mesh/view/supervisor paths under a common installed host root. Missing, changed, extra or incorrectly mapped entries block publication. Plain notices and explicit distribution approval remain required; checksums do not grant rights.

## Acceptance boundary and CI

The neutral `surface` fixture crosses declaration parsing, both adapters, checked staging and relocated Desktop/artifact readback; a station-contract fixture checks the same inventory under a relocated host root. Neither is an actual installed native application. The reviewed shared template has an intentional exact hash; real browser checks compare computed styles/geometry for light/dark and narrow/wide layouts, assert chooser/action row and vertical-centre alignment, label centring, long-filename shrink and declared help activation, and exercise file selection, Done, error/Copy, Cancel and X/Escape without packaged upload. Setup-only rules align actions/label content; existing error-caption typography is shared with a non-error caption class, the file section reuses the dialog stack gap, and the link rule gains a setup-link selector. Desktop setup and unrelated field-label computed styles remain unchanged. The fixed chooser/action widths, padding and gaps fit from about 339 CSS pixels; automated narrow coverage uses 360 and 400 pixels, not an unsupported 320-pixel restyle.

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
