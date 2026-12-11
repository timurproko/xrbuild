# Design

## Context

See `proposal.md` for motivation and base provenance. PR #186 supplies the app-specific preflight and plain preservation diagnostics; this feature deliberately changes only its entirely-absent case.

Observed implementation:

- `signing.mjs` reads `config/plugins/platform-headset/signing/<package-id>/android.keystore` and `secret.json` with bounded, plain-path, unshared-file checks. Missing files refuse; current checks do not prove the password/alias matches the private key.
- `packager.mjs` exposes read-only `setupStatus({identity})`; the panel calls it before admitting Build. Its later `prepare` binds the existing reviewed signing operation to verified trees, after staging. Generation there alone would not unblock the initial gate.
- The existing `locked` helper writes inside an identity directory. It cannot safely serve first creation without manufacturing an apparent partial identity.
- `mobile-build.mjs` passes passwords to a provisioned packaging library's signer. Redaction exists, but this call alone does not establish that the library keeps passwords off native process arguments. The new guarantee must cover actual signing, not just key creation.
- `dev-workspace.ts` recursively copies the workspace, including `config`, and rebases copied JSON. No signing-directory exclusion currently prevents reading or copying secrets. Source payload rules already exclude credential-named files and keystore extensions; add focused signing-directory fixtures rather than assume those individual-name rules are sufficient.

## Goals / Non-Goals

**Goals:** no manual signing files or provisioning action for new local apps; preserve update continuity; keep existing tool consent and verified target boundaries; keep the engine generic and plugin-owned signing policy explicit.

**Non-Goals:** release/store identity management, certificate rotation, lost-key recovery, device installation, automatic tool setup, secret export, an import form, or automatic migration/deletion of credentials in older development snapshots.

## Decisions

### 1. Build performs provisioning; status remains read-only

Add an optional neutral packager `prepareBuild({identity, log, signal})` lifecycle hook, invoked only inside the admitted package job before resolve/stage. It receives the frozen resolved identity, not author source or output trees. Existing packagers are unchanged; no headset-specific branch goes into the engine.

Headset status classifies signing as **absent**, **usable**, **blocked** or **busy/interrupted**. Absent is eligible for automatic creation only if the package directory itself does not exist and every existing ancestor is safe. An empty directory, extra files, one-file pair, unreadable path or uncertain ownership is blocked, never treated as absence. Status can report signing as ready-to-build with detail `A local signing identity will be created on first Build` when absent; tools still gate overall readiness. It never writes files, acquires locks, launches key generation or exposes credentials. Cryptographic validation, where needed, is read-only and bounded; unchanged safe identities may cache that result by checked file identity, not by package ID alone.

The job hook checks tool readiness, acquires the per-app lifecycle lock, rechecks identity state, creates only an absent identity, or verifies a complete existing one. Any refusal happens before package staging. After the hook, recheck readiness and proceed through the normal pipeline. The target's `prepare` and zero-argument native operation keep their current resource restrictions and immutable-key checks; provisioning is not an output-tree write exception. Keep Setup tool-only and offer no new provisioning button.

Alternative rejected: generation in `setupStatus`, which would mutate on page open; generation only in target execution, which misses the panel gate and detects bad identities too late.

### 2. One identity per workspace/package ID, never an inferred replacement

Keep the current two-file layout and alias/password compatibility. A complete existing identity stays byte-for-byte unchanged. New identities use a fixed safe alias, independent random password with at least 256 bits of entropy, and a long-lived local certificate. Use the explicitly provisioned JDK's keytool, never PATH/global discovery or downloads. Feed the password via piped stdin, not an argument, environment variable, command string or temporary password file. Use fixed subject/options, no personal machine identity, and the same password for store and key as required by the existing build contract.

Before publication and before accepting an existing pair, prove both store readability and alias/private-key access, not merely JSON validity or certificate listing. Use a fixed reviewed JDK helper or equivalent read-only private-key check with secrets on stdin and bounded output. Fail closed on wrong password, missing alias, non-private entry, mismatched key/certificate, unsafe permissions/owner or file replacement. Never rewrite a legacy identity to add metadata. New `secret.json` may include non-secret version/local-origin metadata to explain the creation note; no caller or browser receives its password field.

Store one non-secret creation note for newly generated pairs: `New local signing identity created for <package-id> in <selected-workspace signing directory>`. Emit it once in the creating job and show the same note in subsequent ready checklist details. Reused legacy identities get a ready/use-existing detail, not a false creation claim. Keep invalid/partial diagnostics plain, rooted in PR #186's preservation guidance, with no raw tool output containing secrets.

Alternative rejected: a workspace-wide/shared default key or automatic repair, both of which risk update continuity and ownership ambiguity.

### 3. Exclusive private generation followed by atomic publication

Use a separate per-app lifecycle lock beneath a private control directory outside the final package directory, so merely locking cannot turn absent signing into partial signing. Both provisioning and packaging coordinate through the same app-level lifecycle rules. A contender either waits boundedly/rechecks after completion or returns an actionable busy diagnostic; it must not create another published identity.

Before any password bytes are written, create a private temporary generation on the same filesystem under signing storage. Enforce current-user-only access: user-only directory/file modes on POSIX; a protected Windows DACL for the current user, using the current user SID and reviewed fixed permission operation. Check ownership and effective ACL rather than relying on `chmod` on Windows. Do not remove broad inheritance on an existing user directory or silently change existing identity permissions; refuse unsafe state with recovery guidance. Fail closed if restrictions cannot be established.

Write both files exclusively in the private generation, flush/close, validate the pair and permissions, then publish the complete directory via same-volume atomic rename under the exclusive lock after rechecking that the final destination is still absent. Reject any destination collision; never merge, replace or delete a pre-existing directory. Tests must cover the platform's rename/no-overwrite behavior, not assume a rename API always refuses an existing empty destination. Recheck published bytes before handing them to the normal build.

On normal failure/cancellation, stop and drain owned subprocesses, then remove only this invocation's proven-owned temporary generation. After a hard crash, never claim a half-pair is ready: report the interrupted lock/generation with a safe recovery sentence. A later recovery may clean only a generation proven to belong to a dead operation; uncertain or foreign leftovers stay blocked. No generic stale-lock deletion or timed takeover. If cancellation arrives after complete publication, retain the identity for the next build.

Alternative rejected: writing the two final files separately, which exposes a partial identity and makes crash recovery indistinguishable from user-provisioned material.

### 4. Protect passwords throughout actual signing

Audit and, where necessary, replace the packaging library's signing wrapper with the fixed explicitly provisioned signer invocation using its stdin password source. No password-bearing wrapper may remain behind the new flow. Tool arguments contain only fixed options, checked paths and non-secret alias; no shell interpolation or inherited password environment. Scope child environment, timeouts, cancellation and process cleanup as in existing reviewed operations.

Bound captured stdout/stderr and scrub the exact secret on every success/error/log path before propagation. Avoid logging prompt input, full spawn options, secret JSON, environment dumps or raw subprocess exceptions. Tests intercept actual generation, verification and signing spawn boundaries and deliberately echo synthetic passwords on failure to prove the guarantees; checking a high-level mock alone is insufficient.

### 5. Treat the whole signing subtree as private

Exclude signing directories and private generation/control directories before recursion in development snapshot copying, refresh, saved-JSON rebasing and related scans. Keep the exclusion path-scoped to private plugin signing storage so ordinary authored app assets named `signing` are not accidentally removed. Canonical-source traversal must also prevent internal links/aliases from reintroducing the private tree. Tests use synthetic secrets and instrument reads to prove the copier never opens them; unreadable sentinel storage must not break an otherwise valid snapshot.

A reused old snapshot might already have its own credentials: do not delete, replace or silently treat them as new. Do not copy them into refresh backups; leave existing storage untouched with a safe private-state diagnostic if a refresh would duplicate it. Document explicit manual remediation separately. Newly isolated development workspaces build with their own local identities and may require uninstalling an app installed from a differently signed workspace; isolation must not copy the source workspace's key to avoid that.

Keep signing material out of Git by default even if a selected workspace is versioned: establish an idempotent signing-directory ignore entry before creation, refuse already tracked signing paths and fail closed if the exclusion cannot be established. Test this only in disposable repositories. This does not pretend to prevent an intentional forced add by the user. Package and source producers must skip private workspace storage, refuse explicitly declared sensitive input, and keep both permanent and temporary signing material out of verified trees and artifacts. Add synthetic sentinels to source-export, pipeline/public leak and snapshot fixtures. No credential exemptions, scanner bypasses, secret manifests or signing bytes in portable reports.

### 6. Local development only; import is separate

README and the headset README replace the manual-provisioning-only rule. Explain the selected-workspace directory, both files, and a recommended private encrypted backup outside Git and automatic snapshots. Losing the original key prevents updates to already installed apps; installing a newly signed build requires uninstalling the previous app and can remove its data. A new workspace/key is not a recovery of an older installed app's identity.

These are persistent **local-development identities**, not a store/release workflow or a claim that a package is production-ready. Release/store builds need deliberate ownership, original identity retention or the store's signing enrollment, certificate/policy review, secure backup/recovery and a separate release-signing feature. No release toggle or automatic promotion is added.

Import UI is deferred to keep this security change focused. A future explicit `Import existing identity` flow must accept a selected keystore plus alias/password through a secure field, validate it before atomic placement, never overwrite existing/partial files, and keep all input out of logs/arguments. Existing complete manually provisioned pairs remain supported now, with restoration guidance. Owners of previously signed apps should restore their original identity before the first build, not let absence create a different one.

## Existing UI reused and proposed UX

This inventory comes from `ui/app.js`, `ui/package-setup.js`, `ui/index.html` and the headset status producers, not a running browser. No new screen, signing form, confirmation dialog or Provision action is proposed.

1. **App → Build tab → Headset platform.** Reuse the current platform selector, `Embedded` toggle, `Package version` field and the action labelled **Build** (not a button literally labelled Build package). Keep title/other identity fields and the **Builds** history list unchanged. Package ID remains derived and hidden. Build becomes **Setup** only when prerequisites need attention. Initial checks keep the current disabled/busy Setup or Build button and spinner/tooltip behavior.
2. **Existing Setup dialog.** The Setup action opens **Headset setup**, with subtitle `Install missing prerequisites, then build the package.` It contains the current ordered cards **Java JDK**, **Android SDK**, **Gradle**, **Packaging library**, **App signing identity**. Tool cards keep **Install** and, when needed, the checkbox **I accept the license**; Install opens the shared tool-progress dialog and then returns to the checklist. The checklist keeps its corner **Refresh** icon and **Close** icon plus footer **Close** and **Build** buttons; footer Build becomes enabled when overall status is ready. Merely opening/refreshing never creates a key.
3. **Signing card states.** For wholly absent signing storage: show **App signing identity — Ready** with `A local signing identity will be created on first Build` (and package ID/location context), no Install button and no password input. A valid legacy pair shows **Ready** with use-existing/location text. A newly generated pair shows **Ready** with the same one-line local-creation note emitted in the job. Partial/invalid state shows **Blocked**, preservation/restoration detail, and no Install/repair control; overall readiness keeps Build off. Currently missing non-installable cards render a disabled Install placeholder, and `packageChecklistHtml` hides all `detail` text for ready cards. Therefore implementation explicitly changes the existing renderer to allow safe ready-row notes rather than falsely claiming the current UI already shows them. No always-visible signing row is added to the main Build tab; a ready checklist can be inspected while already open/refreshed, otherwise the creation log and docs carry the note.
4. **Build progress and logs.** Pressing Build immediately opens the existing **Building package** progress dialog. Generation happens within that same job before the four pipeline stages; no extra signing popup. The creation line appears in its scrollable **Build output** log (`#job-progress-output`), copied through the existing **Copy job log** icon, and retained in the console's **Jobs** entry for the package job. The running footer has **Cancel**; the corner Close hides the dialog without stopping the job. Existing **Autoclose on finish**, success **Package built**/**Close**, and failure **Package build failed**/**Retry** behavior remain. A provisioning failure uses that same error/log presentation, with no passwords. A partial identity refused by prerequisite status uses Setup's blocked signing row and existing button reason/tooltip, not an artificial successful build job.
5. **Explicitly deferred.** No **Import existing identity** button, file picker, alias field or password field lands in this PR. That follow-up will need its own UX approval. No port 5194 preview is started until the person approves this UX and implementation is working.

## Risks / Trade-offs

- **No local files cannot prove no historical installation exists** → Explain update continuity and backup before describing automatic signing; never promise recovery or store suitability.
- **Windows access controls differ from POSIX modes** → Platform-specific user SID/DACL enforcement and synthetic permission tests are a blocking acceptance condition, not a best-effort warning.
- **A library might hide password-bearing subprocess arguments** → Cover the final signer boundary directly and replace opaque password transport when it cannot meet the contract.
- **A killed process cannot execute cleanup** → Atomic publication plus explicit interrupted-state diagnostics; no silent stale-lock takeover or key replacement.
- **Status could become expensive** → Bounded validation, unchanged-file cache invalidation and no private tool output returned to the browser; Build always revalidates under lock.
- **Older snapshot credentials may exist** → No destructive migration; avoid new copying, explain privacy remediation, and preserve the original snapshot.
- **Filesystem rules are not a hostile same-user sandbox** → Recheck paths, ownership and handles, retain existing immutable-byte checks, and document the existing trusted-tool model.

## Migration Plan

Land PR #186 first, retain its diagnostics and existing identity layout, then add the optional generic job hook and plugin implementation. No real identity migration or regeneration is needed. Rollback removes automatic provisioning code but keeps every generated complete identity usable by the old reader; never delete keys as rollback. Update root/headset READMEs and `docs/packager-setup.md`, development snapshot and privacy documentation together with behavior.

## Product decisions for review

The owner already approved no-prompt creation, preservation and safety in principle. These recommendations make the remaining scope explicit for plan approval, rather than inventing additional signing setup:

1. **Should automatically created identities be local-development-only?** Recommended: yes. Persistent local updates work with the same retained identity; store/release signing remains separate and is not certified here.
2. **May import-existing UI be a follow-up?** Recommended: yes. Preserve existing complete identity support and restoration guidance now; add secure keystore/alias/password import as its own planned change before claiming all previously signed apps have a no-manual-files migration path.

No new decision is needed about automatic creation itself. The coordinator's latest instruction explicitly withdraws earlier implement-without-waiting approval: implementation and the port 5194 preview wait for approved UX. This plan does not add a manual Provision action.

## Focused validation plan

Only synthetic identities in disposable storage under the crew task output folder. Do not read, copy or print any real signing material from the ordinary workspace, development workspace or primary checkout's private workspace. Do not start a device or touch ports 5192/5193.

After implementation works, start this worktree's `tools/dev-panel/dev-panel.mjs` with `XRB_PANEL_PORT=5194` and its own isolated snapshot outside the checkout, as requested by the coordinator. Apply the signing-copy exclusion before preparing that snapshot; do not read real source signing material. Report its URL and that any created identities are dev-snapshot-only, not the person's real workspace identity. Leave that explicitly requested preview running for the person, overriding the earlier generic stop-all-disposable-servers rule only for this preview. Do not start it during plan-only handoff or claim automatic signing works before implementation.

Planned focused tests: headset signing lifecycle and actual child-argument transport, panel selected-identity/admission with legacy hook compatibility, source payload/export signing exclusion, development snapshot copy/refresh privacy, and selected public-build leak fixtures. Fault injection covers each write/flush/publication boundary, process cancellation/crash, concurrency, linked/shared/foreign files, wrong alias/password, permission refusal, complete identity reuse and failure after successful publication. Add no broad root test invocation. A real tool probe, if available after approval, must use only a newly generated disposable synthetic identity and report separately from mocked fixtures; no device acceptance claim.
