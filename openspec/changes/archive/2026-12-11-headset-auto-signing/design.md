# Design

## Approved UX and scope

The owner approved fully automatic signing and lifted the implementation hold. A first explicit Build silently creates an identity only if the app's signing directory is wholly absent. The only new visible output is two lines in the existing **Building package** dialog's **Build output** log: creation for the package ID, then its location and backup advice. These lines also remain in the console's Jobs log and existing Copy job log output.

The existing **Build** button, **Setup** action, **Headset setup** checklist, tool Install/license controls, Package version and Embedded fields stay unchanged. **App signing identity** simply shows **Ready** for an absent or complete structurally usable pair. No ready-card detail renderer change, new dialog, button, toast, prompt or extra user step. Partial/invalid state stays blocked with plain preservation guidance, never repaired. No Provision action. Import-existing is a separate follow-up; complete original pairs remain compatible. These are persistent local-development identities only, not a release/store signing workflow.

## Context and architecture

PR #186's preflight is the base. Its structural signing reader checks bounded plain/unshared files, but no cryptographic key access. The panel gates packaging by read-only status before the later target prepare hook. Add optional generic `prepareBuild({identity, log, signal})` to the packager metadata; invoke it in the admitted job before source/content staging or removal of old output. It captures only the frozen resolved identity and job input, not a target write exemption. Other packagers are unchanged.

Headset pre-build validates the configured toolchain, cryptographically verifies complete pairs, or creates only a wholly absent directory. Malformed files, wrong alias/password/private key, unsafe ownership/permissions, symlinks/hardlinks, existing empty directories and interrupted control state refuse before staging. Status checks remain read-only and cheap, while Build performs the full private-key proof. Existing target operations still freeze/check key bytes and expose only zero-argument capabilities.

## Private lifecycle

Use the already provisioned JDK with a fixed reviewed helper/keytool and password supplied on private stdin. Passwords have at least 256 bits of random entropy; no process arguments, password environment, temporary password files or captured tool output contain them. The same guarantee applies to actual final package signing: replace opaque library transport if necessary with the configured signer's stdin source. Fixed options, bounded output, cancellation/timeouts, sanitized errors and child-only environments apply throughout.

Create temporary generations on the same filesystem under private signing storage, with current-user-only permissions before writing secrets. POSIX uses user-only modes and owner checks; Windows uses a protected current-user DACL and owner validation, not chmod alone. Keep existing identities unchanged, including legacy metadata. A complete key/secret pair is validated, flushed and atomically published under a per-app lock outside the final identity directory, only if the destination is still absent. Reject collisions; never replace/merge even an empty directory. Normal failures clean only proven-owned temporary files; hard-crash locks/generations are explicitly reported and never silently taken over. Retain the complete identity after later build failure. Rollback never deletes generated keys.

Keep the current two-file layout under the selected workspace: `config/plugins/platform-headset/signing/<package-id>/android.keystore` plus `secret.json` with alias/password. A fixed local subject avoids personal identity. Validation proves private-key possession matching the certificate, not only store readability. Both provisioning and packaging respect lifecycle locks and existing byte-integrity checks.

## Private storage boundary

Exclude the entire private signing subtree and its control/generation material before development snapshot traversal/read/copy and JSON rebasing, including canonical aliases. Reuse never deletes existing snapshot keys. Refresh keeps an old snapshot as an atomic renamed backup rather than copying its signing files; no new snapshot receives source identities. Prepared-runtime copying must not reintroduce signing storage. Versioned workspaces establish an ignored signing path before secret creation and refuse tracked signing paths. Source/package producers exclude private non-input storage and refuse explicit sensitive inputs; extend focused leak fixtures rather than add scanner exceptions.

Back up both files privately, preferably encrypted outside Git and automatic snapshots. Losing the original key prevents updates to installed apps: a new identity requires uninstalling the old app and may lose app data. A fresh workspace cannot infer historical installations. Store/release builds require deliberate identity ownership/enrollment, certificate/policy review, secure backup/recovery and separate release signing.

## Validation and preview

Use synthetic identities only in disposable storage under the crew task folder. Cover permissions, real child argument boundaries, cryptographic mismatch, crash/failure/cancellation boundaries, concurrent creation, no replacement, retained identity after failed build, panel admission/hook compatibility and snapshot/export/public leak exclusions. Run only focused tests, no full suite. Never read/copy/print actual signing material from the person's workspaces or primary private checkout; never use ports 5192/5193 or start a device.

After implementation works, start this worktree's dev panel only on **5194**, using its own isolated outside-checkout snapshot with signing exclusions applied before copying. Report the reachable URL and exact implementation head. Identities created there are dev-snapshot-only, not the person's real workspace identity. Leave only this explicitly requested preview running.
