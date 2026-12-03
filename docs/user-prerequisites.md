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

No archive choice, original/converted user data, data digests, author receipt or provisioning result is a package build input or portable report field. Tool/code hashes and ordinary redistribution/notice checks remain required. Notices stay plain files: no extra licence dialog, prompt, banner or notice message.
