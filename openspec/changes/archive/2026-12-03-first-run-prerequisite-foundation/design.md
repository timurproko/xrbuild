# Design

## Context

See `proposal.md` for motivation and the three-part delivery boundary.

Observed implementation:

- `hand-mesh-contract.ts` strictly parses version-two `handMesh` metadata and `packagePolicy`; `mesh-package-launch.ts` already separates scalar arguments from inventoried file/directory operands.
- `hand-mesh-package.ts` verifies the author prepared generation, resolves explicit approved payloads, freezes a CPU launch and emits `hand-mesh/mesh.json`. It does not describe destination-user data or first-run tools.
- `hands-mesh-setup.js` contains the required view and panel HTTP/job implementation together. It imports the icon/progress helpers and log Copy helper, uploads chosen files to the panel, and has panel-branded recovery text. Its existing corner X/Escape hide without stopping a running job; Cancel stops it. Done currently leaves the file row present.
- Dialog styling is shared across `design-system.css`, `hands.css` and `style.css`, including global variables, layout and hidden-state rules. Preserving only the file-row rules would not preserve the view.
- Native `PackagedMesh` owns asynchronous exact-inventory verification with a separate five-minute budget. Its gateway and `main.cpp` launch admission currently support local app content only. Neither has a prerequisite runner/dialog host.
- The delivery scanner treats internal view identifiers as build-tool markers. Supplier-path reviews cannot authorize this first-party resource. Existing final-artifact reconstruction must remain the authority for shipped bytes.

## Goals / Non-Goals

**Goals:** freeze a reviewable generic contract; provide one actual shared renderer with a default panel adapter; stage exactly checked tools/resources; refuse unsupported real consumers; allow follow-ups to implement the native side without relying on private CLI conventions.

**Non-goals of this PR:** native process execution or file picking, writing a real user store, advertising a first-run host capability, published-page mesh admission, changing existing author setup or CSS, private plugin wiring, station installation/hardware certification, and source-export consumer activation. These are not silently treated as completed work.

## Decisions

### 1. Attach one optional prerequisite to the checked package policy

Add `packagePolicy.prerequisite` with its own `version: 1`, rather than a new delivery graph node kind or an author setup command. It is valid only on the already checked version-two mesh declaration. Absent metadata has exactly today's semantics.

The data shape contains:

- `id`: opaque stable prerequisite identity, independent of application identity; at most 128 safe identifier characters.
- `store`: `knownFolder: "localAppData"`, a single safe `child` identifier, an opaque `schema`, positive `version` and bounded `compatibility` identity. Resolve directly beneath the Windows known folder, never beneath an app-name folder. No environment expansion, absolute root, nested traversal or fallback folder is allowed.
- `texts`: title (80 characters), status (240), file-row label (160), chooser label (80); plain text, no markup/control characters/URLs or script expressions. The plugin cannot supply layouts or button placement. Install/Cancel/Close remain shared view actions.
- `accept`: at most eight explicit bounded file extensions, validated as chooser hints rather than a security decision. The converter must inspect actual input bytes.
- `check` and `install`: protocol version, contained inventoried program/cwd and at most 16 bounded arguments. Reuse package launch path/literal validation. New typed operands identify `input-file`, `user-store` and `scratch`; they are host-issued capabilities, never interpolated browser paths. The selected file is read-only and available to install only. Check cannot receive an input-file capability or a writable store capability.
- `limits`: explicit integers no larger than core ceilings: archive 256 MiB, process memory 512 MiB, scratch 768 MiB, store 128 MiB, check 30 seconds and install 120 seconds. Output frames are bounded independently; progress cannot extend any deadline. Plugins may request stricter limits, not larger ones.

A declaration is at most 64 KiB. Duplicate identities with incompatible schema/compatibility/store mappings fail. Another app may reuse the same compatible identity; neither app changes the store location. Package-only conversion does not replace existing author tools.

Alternative rejected: reuse arbitrary author setup scripts. Those admit source paths, downloads, shell/runtime discovery and author receipts, none of which is a destination-user execution contract.

### 2. Define a protocol, not a wrapper around exit codes

Document and implement pure validators for a version-one operation envelope: random operation identity, operation (`check` or `install`), compatibility request and host capability operands. Native transport will be private inherited IPC, not HTTP upload or a general subprocess API. Bounded progress/result messages carry that version and operation identity; unknown keys, foreign identities, unsupported states or malformed frames fail closed.

Check results distinguish `available`, `missing`, `invalid`, `incompatible` and `failed`; install distinguishes candidate completion, `cancelled` and `failed`. Process exit zero is not availability. Candidate completion always requires a fresh compatible check. Progress frames are at most 8 KiB, retained diagnostic text at most 64 KiB, aggregate result/inventory at most 1 MiB and inventory at most 4096 regular files within the store byte ceiling. Errors exposed to the view are sanitized bounded codes/text, not raw author paths, arbitrary child logs or model contents.

The final runtime contract requires exact membership, sizes/hashes and domain/schema validation of immutable checked store snapshots; no presence check or stale receipt is sufficient. Links, reparse ancestors, hardlinks, case collisions, unexpected entries, incomplete markers and changed bytes fail. The eventual mesh consumer must consume the validated snapshots or revalidate its own immutable snapshots before processing; a successful earlier check cannot authorize later unchecked opens.

Install writes only into host-owned scratch. The eventual host serializes by current user plus store identity, rechecks after acquiring the lock, validates the completed candidate, publishes atomically with checked recovery metadata outside the exact store root and preserves a valid old store on failure. Crash recovery and cancellation own scratch and publication together. This PR supplies schemas/transcript tests for those responsibilities, not filesystem enforcement. Existing standalone CLI tools are not automatically compatible; integrations must implement the agreed adapter later.

### 3. Keep the existing renderer and inject transport/state

Refactor `openMeshSetup` so the template remains in one module, with its default call signature backed by a panel adapter. Move panel plan/upload/jobs/cancel and branded authoring recovery text out of the host-consumable dependency closure. Keep the authored markup/classes and every existing CSS file unchanged.

The renderer accepts validated text/state plus transport operations for plan, choose, install, progress, cancel and hide. Its host adapter consumes only the checked prerequisite plan; its production IPC implementation belongs to part 2. Part 1 uses an in-memory adapter fixture, never a browser upload pretending to be native picking. Both adapters share file-name rendering, progress title, icons and Copy behavior. Shared pure helper extraction is allowed; do not copy the dialog or include the entire panel application.

Stage a deterministic resource bundle from this same module and the actual existing stylesheet/helper dependency closure. Preserve selector order, variables, fonts, keyframes, base/hidden rules and theme semantics; no handwritten CSS subset or override sheet. Read-only bundling may remove unused JavaScript and authoring-only comments, but must not rewrite CSS declarations, rename classes or create another authored template. Equivalence tests compare DOM, computed styles and action bounding boxes at fixed viewport/theme, including long labels, against the existing panel baseline.

Packaged hooks supply initial title/status/file/chooser text and hide the entire file row on Done. Panel defaults, upload ordering, consent, refresh/reinstall and recovery remain unchanged. Hide/cancel are separate events; dismissal disposes view subscriptions and does not transfer child-process ownership to the removed DOM node. No extra Skip, legal, notice or recovery dialog is added.

### 4. Freeze resources and capabilities through the normal delivery pipeline

Extend mesh manifest/configuration with a versioned prerequisite projection. Resolve check/install programs and package operands against the final selected CPU inventory, not ambient runtime/source files. Keep required notices as plain files, maintain explicit distribution approval, and inventory the shared view/resources alongside tools. Resolve never launches a converter or reads destination-user data.

Carry this snapshot through `host-package-config.ts`, staging, deeply frozen target metadata and `hosted-artifact.ts` reconciliation. Desktop and station target contracts consume the same verified tree. Source/built-app consumers must either retain a supported declaration through their checked mapping or explicitly refuse this optional feature; do not silently drop it.

Bind required `user-prerequisite-v1` support to checked host build/artifact metadata and the target's resource/reconciliation contract. The metadata must bind the actual host executable/resource hashes; caller-supplied flags, target assertions or copied stale sidecars cannot grant support. Do not execute an unverified host to discover a capability. This PR's ordinary native builds do not advertise support. Fixture-host metadata can exercise projection/staging in isolated tests only. A real package requesting the feature remains blocked until its native consumer lands.

Embed affects only app content. Both values resolve identical prerequisite bytes. This PR does not loosen the local-only native gateway or claim that carrying bytes enables published-page execution.

### 5. Audit internal resource identifiers without permitting visible branding

Issue non-serializable first-party resource proof only from the core resource builder/resolver, bound to exact source-derived bytes, destination mapping and audited non-visible identifier occurrences. Scan the rest normally. Only internal class/style/helper identifiers from the existing view closure qualify, not visible strings, logs, title, accessibility text or error messages. Plugin manifests and supplier review declarations cannot mint this authority.

Add a dedicated capability rather than a path-prefix waiver or a broad marker exemption. Recheck proof during staging and final reconstruction; changed bytes, added occurrences, missing findings or remapping fail. No exception admits author paths, credentials, unsafe entries or unverified bytes. Existing source-export branding restrictions remain unchanged; a future neutral built-app consumer needs an explicit audited resource mapping, not inherited relief.

## Verification and delivery series

This PR has four corresponding implementation outcomes: strict declaration/protocol; shared view/adapters; frozen capability-gated closure/resource admission; cross-surface fixture integration. Each outcome lands its own tests and documentation.

Focused local checks after approval will cover declaration/protocol rejection, existing setup browser behavior, both fixture adapters, computed layout/Done/Copy/Cancel/X/Escape, checked staging and Desktop final-artifact mutation. A neutral `surface` fixture contains only synthetic data and fake tools; a model-free transcript is not native process or real archive acceptance. Use task-owned disposable output, never the real LocalAppData store.

Part 2 will implement and test the native state machine: asynchronous check alongside immediate app/skeleton startup; available means no dialog; otherwise at most one dialog per launch; successful visible install attaches only to the current consumer epoch after a fresh check; Cancel stops the owned tree and leaves this launch skeleton-only; X/Escape hide without cancellation and prohibit attachment this launch. Hidden work remains owned, bounded and cleaned; a resulting valid store can be reused on the next launch. No dismissal is a permanent opt-out. Recheck every launch and before attachment, including tampered-store and concurrent-app cases. App exit terminates owned work with recovery of interrupted publication. Actual Windows Job Object containment, handle restrictions, disk/memory/time enforcement and current-user locks are required, not merely mocked limits.

Part 3 will add the owning-top-frame/origin/authenticated bridge needed for published app content, neutral package-only native titles/resources/diagnostics and common Desktop/station integration. Never share installer capabilities with app content, foreign frames or arbitrary origins; no credential-in-URL workaround, remote installer or wildcard CORS. Tests must include missing, valid, invalid, cancelled, X/Escape closed, second-app reuse, concurrent installs, tampered/incompatible stores, permissions, app close/crash and interrupted native jobs in both Embed modes. The same dialog runs as the app's Windows user, not an unrelated operator account. Existing provider acquisition/leases and verification/preparation budgets must remain intact.

Full control-panel and desktop-package suites belong in head-bound CI, along with native host build/tests via explicit CI dispatch when native code lands. Current draft PR CI skips broad Node and native jobs, so merely opening a draft is not evidence those ran. Plan publication runs only name/spec/body checks; later implementation publication must dispatch CI on its exact head without waiting for completion. Reports must distinguish pending/skipped results from passing tests.

## Risks / Trade-offs

- **Partial series could be mistaken for a feature release** → keep unsupported-host refusal and document the boundary; never advertise the native capability early.
- **Shared stylesheet cascade could drift during extraction** → do not edit existing CSS; use the actual source closure and computed-style/geometry regression checks, not a restyled copy.
- **Resource exceptions could launder branded plugin content** → resolver-only exact-byte/occurrence proofs, negative visible-string and remapping tests, no plugin waiver.
- **A checker result could race store replacement** → final native design requires checked immutable snapshots and current-user publication fencing, not remembered success flags.
- **A converter could escape declared limits** → schemas alone do not sandbox code; part 2 must enforce OS containment and handle/scratch ownership before advertising support.
- **A private target or plugin cannot adopt the protocol in this checkout** → retain actionable refusal; coordinate a separate owning-repository change without copying private code or names.
- **Synthetic tests cannot establish actual input compatibility, rights or station hardware behavior** → retain distribution/legal gates and report unavailable real archive, second-account, read-only relocation and station measurements explicitly.

## Migration Plan

Land this additive foundation with real-host capability absent. Existing plugins, author setup, Run, Publish and ordinary packages continue unchanged. After separately approved native and integration changes, checked hosts may advertise the capability and plugins may opt in. Rollback removes the optional declaration from opting-in plugins or selects a supported preset; do not delete, move or migrate user stores. Unsupported versions always refuse rather than guessing.
