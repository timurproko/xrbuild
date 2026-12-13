# Proposal

## Why

The owner observed 114 GB in four development-sandbox folders from two removed worktrees, plus tens of GB and hundreds of unmanaged short-path test/native workspaces from one day. Development signing identity can currently exist only in a sandbox or its full-size backup, making safe automatic cleanup impossible without first separating credentials from disposable output.

## What Changes

- **First outcome:** one private, durable development identity store at the selected original XR Build home's `keys/dev/v1`, separate from existing real signing directories. Compare stable-store and refresh-copy designs; recommend the store, narrow dev-only reference, private verified legacy migration and preserved identity bindings.
- Real signing material never enters the dev store or a snapshot; real paths stay unchanged. Classify the whole dev subtree as private, skip it before content reads/copies, verify permissions and conditionally enforce untracked/ignored storage when the home is inside Git. The owner's actual default home is not Git, per the corrected brief.
- **Second outcome:** after accepted legacy identities are preserved in that small store, automatically collect recorded-owner orphan sandboxes and bound backups to one, expiring at the next successful distinct start. The earlier indefinite signing-backup retention exception is withdrawn. Unknown owner/live lock/unsafe path and genuine migration failures remain fail-closed, not falsely reported success.
- One explicit size-reporting wipe removes eligible disposable groups and owned test runs while preserving the dev store. Separate `--include-identity` reset warns that apps signed with that key must be uninstalled before installing a newly signed build; never remove real signing or uninstall a device app automatically.
- **Third outcome:** consume workflow-owned `DELIVERY_SCRATCH` for test/disposable native commands, otherwise one documented per-run fallback; migrate every test-temp allocation through one owned helper, enforce an alias-aware direct-use guard and perform a safe one-time exact-family system-temp migration in the same wipe command. The source inventory records471 matching lines in348 files. MyWorkflows alone owns task allocation, markers, crash aging, finish cleanup and the shared AGENTS template rule.
- **Fourth, separately gated follow-up outcome:** bound proven-owned regenerable real-workspace output after successful producer commits: current plus one rollback runtime/output, newest three local publication releases plus live/requested/readers, current referenced package stores and one declared SHA download blob. Retain active/unknown/user-authored/KEEP/recordings/final artifacts and Git/LFS-pinned dependencies; never blanket-delete surveyed build/.xrb/third_party or remote releases. The survey measured58.71/15.28/6.45GiB in those roots, not all proven disposable.
- Cross-cutting: every cleanup candidate ends removed, kept with a named reason or failed with a named error. Durable pending records retain sizes/ages and retry on applicable starts/finishes/cleanup; warn at1GiB or24hours, then at3 attempts or7days remove only freshly proven expendable/no-live data or escalate unique/protected state once with an exact safe command. Workflow/Crew own corresponding pool/task records and Crew start/status integration; no silent pool/probe fallback or local force-by-age override.
- Developer docs/README and the three named archived designs use managed commands instead of invented drive-root/personal scratch paths. The original personal-example correction remains a small separate implementation commit.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: dev identity-store ownership/migration, disposable sandbox/backup cleanup and lock-aware wipe/reset; workflow scratch/temp-helper/legacy-family cleanup, path-budget contract and durable visible pending/retry/escalation.
- `build-pipeline`: bounded owned workspace generations, lease-aware retention, local-release/storage closure and safe declared-download reuse without removing user data or pinned inputs.
- `platform-targets`: isolated dev signing by store reference while normal workspace signing, atomic/private generation, existing-identity protection and delivery exclusion remain intact.

## Impact

Core dev-workspace/launcher, private-signing classification/index, plugin-service/public context and packager admission; embedded headset signing resolver/lifecycle/ignore/privacy tests; new identity/cleanup/lease modules and shared contained-storage utility; test/native runner and complete temp-helper call-site migration/guard, affected manifests/local links/CI entry points, producer/cache/output leases/local publisher/fetch retention and docs. The complete file/line inventory is in `temp-call-sites.md`; no survey removal commands are executed. No new registry dependency, real signing migration, tracker/device use, fixed-port change or full local suite.

Lossless automatic admission of completely unproven pre-isolation credentials cannot be reconciled with never importing real keys: those inputs are a security refusal with the explicit reset option, not an accepted permanent-large-backup state. Approval must acknowledge that boundary; ordinary supported isolation-era dev snapshots migrate and clean automatically. This PR remains plan only.
