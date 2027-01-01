# Private workspace

How the ignored `.xrbuild/` clone relates to this repository. See [Confidentiality](confidentiality.md) for what may
never leave it.

- `.xrbuild/` is an independent private Git clone physically inside the checkout but ignored as a whole by core.
  It keeps its own `.git`, `package.json`, `pnpm-workspace.yaml` and LFS attributes/hooks. Never stage the clone,
  its Git metadata/private history or private binaries in core Git, and never enroll private packages in the core
  pnpm workspace. Public promotion is a separately approved, audited source snapshot, not a copy of the clone or
  a history merge. It is not a submodule or symlink.
- Provision each task's private clone explicitly; never junction the primary workspace into a task. Use `XRB_CORE`
  to select that task's core. Private uncommitted or unpublished work in a clone is never disposable.
- Core CI runs without private assets or credentials. Private dependency/runtime/integration checks belong to the
  private repository. See `docs/workspace-split.md` for staged migration and recovery. Detachment alone does not
  remove private history; keep hosting private until an isolated history audit and separate licensing review.
- **Update** (panel menu, next to Rebuild; `pnpm update:repo` from a terminal) independently updates the running
  core checkout and the selected workspace clone to each `origin`'s freshly discovered/fetched default branch.
  Workspace LFS content downloads before its fast-forward; native plugins then rebuild, plus the host when outdated.
  Each repository reports full before/after commits; already up to date requires a fresh successful fetch.
  A refusal/failure in one repository does not prevent the other attempt, but the overall job fails with both results.
  A shared core/workspace checkout is updated once. Rebuild stays build-only; Update never stashes or discards work.
  Setup and recovery details are below. Dirty state alone never blocks Update: current repositories succeed,
  non-overlapping source edits survive, and workspace user data stays local even when upstream changes it.
  Genuine source collisions and detached HEAD still require attention; a diverged branch is adopted or merged as described under local commits that a pull request already merged, and refused only when that cannot be done safely. An ahead-only branch has
  nothing to pull and succeeds without pushing or modifying your local commits.
  A removed or non-default upstream is not migrated automatically: preserve local work and safely switch to the
  advertised default branch with matching origin tracking, then retry. Never discard work to satisfy Update.
- `pnpm panel:repo`, `start-repo.vbs` and `pnpm fetch-deps:repo` explicitly select the current checkout's
  `.xrbuild/`. Explicit panel workspaces default to port 5181; user-mode panels default to 5180, and
  `XRB_PANEL_PORT` overrides either for that invocation. A port occupied by another workspace is refused, not reused.
  In a linked development worktree (a `delivery start` or pool slot) whose own `.xrbuild/` is not a private workspace
  clone, panel startup automatically uses the [isolated development launcher](development.md#development-panel-with-an-existing-workspace):
  the main checkout's workspace is a read-only copy source, never the running panel's writable workspace. This also
  covers an absolute path to the missing task-local `.xrbuild/`; shortcut bootstrap and the server agree on the
  snapshot identity. The snapshot lives outside Git under `~/.xrbuild-dev/` and defaults to port 5192. Independent
  fresh checkouts configure `XRB_DEV_SOURCE` or use the launcher's `--from`. No source means actionable refusal,
  not an implicit core-only launch. A worktree with its own clone and other explicit workspace paths keep their
  selection. Non-panel repository tools retain the existing relative `.xrbuild` fallback, so select an independent
  writable workspace explicitly for their mutating operations. The snapshot never writes back and preserves local
  settings on reuse; Update is disabled there and source refresh remains explicit.
  `pnpm panel`, `start.vbs` and plain `pnpm fetch-deps --workspace` retain `XRB_HOME`, else
  `%USERPROFILE%\.xrbuild`. The old `%USERPROFILE%\.xr-build` is not migrated; set `XRB_HOME` to keep using it.
  Never set a permanent `XRB_HOME` to the primary checkout: every other checkout would then use its workspace.
- Layout: `projects/<section>/<name>` (projects: a folder with an `xrb-project.json`; sections are the panel's sections,
  `projects/unsorted/` for none, `projects/archive/<name>` archived; folder names unique), `plugins/<name>`,
  plugin-owned originals under `plugins/<name>/samples/<sample>` (imported editable copies go to `projects/plugins/`),
  and `xrb-panel.json`; pinned `third_party/` assets use Git LFS. Ignored: `plugins/*/bin/`, `builds/`, `node_modules/`,
  `dist/`, `build/`, `jsconfig.json`. Never stage credentials, signing material, installed packages, compiled plugin
  binaries, runtime state or generated output.
- Read a plugin's own `DEVELOPMENT.md` before changing it; run its documented focused tests.
- Apps get the SDK from the core's sources, never from a registry: the panel sets `XRB_CORE` for app scripts and
  in its own process; the app's Vite config aliases `@xr-build/sdk` / `@xr-build/ui-kit` to it and dedupes three.
  Workspace code (packagers too) reaches core modules only through `XRB_CORE`, never by a relative path.
- Plugins build against the core with the CMake variables the panel passes: `XRB_PLUGIN_SDK`, `XRB_THIRD_PARTY`
  (selected origin's dependencies), `XRB_CORE_THIRD_PARTY` (core), `XRB_PLUGIN_BIN_DIR` (resolved output).
  Workspace plugins retain `plugins/<p>/bin/`; embedded plugin rebuilds use a core/source-scoped cache under the
  selected workspace's `build/native/`, never embedded sources. Incomplete/failed output is unavailable until a
  successful rebuild. Native provider roots are queried separately; conflicting or invalid roots are excluded from
  runs and package mappings. `--core-only` skips optional plugins; `--plugins-only` rebuilds plugins without writing
  the installed host/product tree. Managed full/core-only rebuilds use selected-workspace `build/native/h-<core-key>/b`
  and publish immutable `r-<generation>/` runtime snapshots. Receipts gate activation; failures never fall back to packaged
  output. Runs, provider queries, icon jobs, packages and CLI host tests use the selected snapshot. Old snapshots and
  product-side legacy plugins are not automatically removed; standalone developer CMake paths remain explicit.
  Rebuild checks desktop prerequisites through an optional checklist. Explicit consent-bound background setup uses
  fixed system packages, a verified official signed-bootstrapper fallback, or pinned fresh `build/native-deps/`
  generations. Toolchain installation is one grouped action; fallback verification/elevation uses fixed arguments,
  exclusive storage, bounded HTTPS downloads and a write/delete-denying verification lease. Checked receipts select dependency
  roots for managed host/plugin builds. Browsing never installs tools. Active setup excludes other jobs/native runs
  and panel quit/restart, preserves failures/foreign locks, and never requests an automatic reboot.
  Core Theme (System/Light/Dark) is immediate browser-local appearance, not a workspace/runtime preference.
  `/design` is a component library, one page per shared component or block, with mocked-only installs/builds;
  old `?case=` links open the nearest page. Same-origin previews share Theme. Its standard XR Build Design header/menu includes
  explicit shared Restart/Rebuild handlers (fixture frames remain mocked) and is exposed in app navigation
  only for Dev/repository launch mode, directly after Settings before the maintenance divider, never inferred from browser query or
  workspace preferences. Registered tools discover the same navigation metadata; managed documents replace stale
  build-time return-address tags with the serving panel origin. Managed tool aliases are bounded, reserved/collision-checked
  local GET/HEAD redirects owned by the selected plugin; short tool routes do not rename provider/storage IDs. Full worktree UX review needs independently provisioned
  task-local workspace data and explicit service setup, not the primary workspace or a synthetic gallery substitute. Preserve a
  running process's mode; never restart active work to change visibility. Keep component visuals in the shared design
  system, including compact ds-choice-list rows, not copied fixture palettes. Shared scrollbars overlay document,
  nested and modal content without gutters while preserving native scrolling and forced-colors fallback; standalone
  static adapters must serve scrollbars.js and workspace-layout.js alongside design-system.js. Apps and Design Main use the shared workspace grid/sidebar/card-stack templates and document scrolling; only isolated workflow demos use preview frames. Layout sizing and rhythm belong in shared primitives, not product-specific copies. Small is the single reduced control size;
  primary buttons do not stretch by default, maintenance colors belong only to bulbs, and warning/error banners
  share geometry and typography.
  See `docs/desktop-setup.md`; actual administrative/native acceptance remains separately provisioned work.

## Update and recovery

Update uses `origin` explicitly, discovers its advertised default branch (not a hard-coded branch name or cached
`origin/HEAD`), fetches that branch even with a narrow refspec, and brings that captured fetched commit into the current branch (a fast-forward, or a merge commit for a workspace branch
with commits of its own, below).
Remote changes after that fetch are picked up on the next Update. Cached menu hints are not proof of remote
currentness: only a successful fresh fetch can produce the job's already-up-to-date result.

Update can recover an independent workspace on a branch with missing, removed or unsuitable upstream tracking. It
selects the advertised default branch and sets up its matching origin tracking only after checking that the workspace
has no uncommitted changes and both the current and local default histories are included in the freshly fetched default.
It leaves the original branch in place. A workspace on another branch with uncommitted changes or commits missing from
the fetched default takes the default into that branch instead of leaving it behind. A branch with no commits of its
own fast-forwards itself, keeping its name and tracking. A branch with its own (checkpoint) commits that no merged pull request carries gets a merge commit
(`Merge origin/<default> into <branch>`, parents HEAD and the fetched commit) built in the object database with
`git merge-tree --write-tree`, then advances through the recoverable checkout, so uncommitted, staged and untracked
work stays where it is. If that merge conflicts, nothing in the workspace is written, core still updates, and Logs and
the Update item's tooltip name the files; merge `origin/<default>` into the branch yourself, then Update again. The core is never held this way: a conflict there makes Update fail naming the files. If
recovery would change protected data, overwrite an ignored file or disturb another Git operation, it refuses; the
attention dialog explains what to resolve. The running core still requires a correctly tracked default branch. Update
never stashes, resets, rebases or forces refs, and never moves a branch that has
uncommitted work or its own commits to another branch (only a clean branch already inside the default returns to it).
A workspace branch whose local default has unmerged commits still stays in place, with a quiet notice.

### Local commits that a pull request already merged

After you edit apps directly and a squash-merged pull request lands them, your branch and origin's default each hold
commits the other lacks. Update proves the overlap with Git alone, no GitHub sign-in: it takes the pull request number
from `(#N)` in an incoming squash subject, otherwise the newest 20 `refs/pull/*/head` refs of origin that have no
`/merge` ref, and fetches them together. A pull request counts only when `git merge-tree --write-tree <squash>^1 <head>`
equals the squash commit's tree. Your non-merge commits inside such a head are adopted: with no pull request found, they
are adopted too when merging them into the fetched commit changes nothing. When all are adopted, the branch (the default
branch or a live branch, in the core or the workspace) moves to the fetched commit through the journaled recoverable
checkout, from the command line too, and an interrupted move resumes on the next Update. Unsaved files are planned as in
a fast-forward: other lines merge, and a same-line clash holds the branch without writing anything, names the file and
asks you to save or undo that line.

The old branch tip stays at the hidden ref `refs/xrb-update/backup/<branch>-<first 12 characters of the old commit>`,
written only when the move happens and never pruned. Logs name the pull request, that ref and the undo command
(`git reset --keep <ref>`); nothing else appears. When a pull request is found, commits it does not carry are replayed on top of the fetched commit (holding the branch when
one clashes). When none is found, the default branch takes a merge commit, as a live branch does, and keeps its history. A merge
commit of your own that a found pull request does not carry is never replayed or dropped: Update stops and names it, since its
resolution may exist nowhere else. When commits were replayed, Logs say how many were not in the pull request.

This cleanliness check is only for branch recovery. On a correctly tracked default branch, non-overlapping tracked,
staged, untracked and deleted source files survive a safe fast-forward; collisions name the first few paths. A matching
branch that already contains every fetched commit succeeds regardless of local work. Any note about ahead-only commits
appears only in the detailed job log.

### Personal files are not source conflicts

Workspace-root `xrb-plugins.json`, `xrb-panel.json`, panel-owned `config/` and your untracked projects are local user data.
Update leaves their working copies and deliberate deletions exactly as they are, even if incoming commits edit,
add or remove the same paths (tracked project files you have not changed follow incoming changes, below). Existing staged user-data entries are preserved too. The locally present generated
workspace `pnpm-lock.yaml` is kept rather than silently regenerated; explicit package preparation owns reconciling
the workspace dependency graph. Core's curated dependency lock remains source and uses frozen installation.

When incoming defaults differ, Update succeeds and names the skipped paths. Inspect them with
`git show <captured-commit>:<path>` (the job output supplies the commit/path), then explicitly adopt wanted settings
through the panel. Never replace personal settings blindly, merge JSON automatically or commit credentials to make
Update work. Tracked files under `projects/` that you have not changed take incoming changes, on the default branch as on a live branch. A tracked project file
you edited (unstaged) that incoming also changed is merged into your working copy with `git merge-file` and kept only
when clean; a same-line clash holds the workspace like a commit conflict. Untracked projects, staged project edits and
deliberate deletions are never replaced.

On a workspace branch other than the default, edits outside protected user data get the same merge: a tracked file you edited that incoming also changed is merged into
your working copy on different lines; an edit you staged is merged in the index too, so committing it keeps the incoming
lines. A same-line clash (in the working copy or in the staged version), an untracked file at an incoming path or a file you deleted that
incoming changes holds the workspace branch (its files remain unchanged, though core can still update). The panel offers a conflict dialog to review the files and the full log. **Cancel** leaves the workspace unchanged; **Update** saves the held copies before replacing them and continuing. On the default branch only `projects/` files are
planned this way when Update fast-forwards, and other overlaps there are refused as before; after a move past commits a merged pull request carries, or a merge commit, source files are planned too. A separate core is planned the same way then, and a same-line clash there is a refusal naming the file that asks to save or undo the line.

The backup is a hidden Git ref under `refs/xrb-update/backup/` in the workspace repository. It is not pushed or deleted automatically, and the panel has no backup-management screen. An agent can inspect and restore these backups from that workspace:

```sh
git for-each-ref --format='%(refname) %(contents:subject)' refs/xrb-update/backup/
git show <backup-ref>:<path>
git restore --source=<backup-ref> --worktree -- <path>
git update-ref -d <backup-ref>
```

Inspect the backup and the current file before restoring or deleting anything. A restore replaces the selected working file; a deleted backup ref is no longer retained by Update. The backup commit message identifies the held paths. Other local changes and the real index remain intact when Update creates the backup.

Current checkouts do not run a checkout procedure. CLI updates normally use plain `git merge --ff-only` with
autostash disabled and untracked/ignored-file protection, including source already staged exactly as incoming.
Panel updates use the recoverable index-aware checkout for every fast-forward so Cancel is safe during Pull;
CLI updates also use it when incoming protected data differs locally. Protected working paths are excluded and
the branch advances to the exact fetched commit, to the merge commit built from it for a branch with its own commits, or, past commits a merged pull request already carries, to the fetched commit with the old tip kept at a backup ref.

The recoverable checkout publishes one immutable prepared journal directory under Git metadata (`ds-update-checkout`),
separately from build resume markers. It has no mutable checkout/ready phase or owner-token file writes. A complete
index snapshot and its ownership file acquire the index lock atomically. New Windows/Linux records bind the PID to
its OS process creation identity, so a reused PID does not strand a dead writer's lock or preparation. Unknown
identities and legacy PID-only records conservatively preserve an apparently live owner. Worktree progress is checked
against the recorded old/new snapshots. Completion atomically retires the directory before cleanup. The next Update
rolls back abandoned preparation and finishes or cleans interrupted publications automatically, including legacy
`journal.next` files. Outside source/index/ref edits and unknown foreign locks are still preserved, never forced away.

### Cancel an Update or Rebuild

The **Updating** and **Rebuilding** dialogs show **Cancel** at the right of the footer, opposite **Autoclose on finish**,
from the moment they open. It stays disabled during prerequisite checks/admission and enables in place when the job
can be cancelled. Repeated actions share that same pending operation rather than queuing a delayed second build.
Cancel stops the active owned Git, package-manager or build command and its descendants, including during
**Apply latest changes… (4/6)**. It prevents later repositories/steps from starting.
After a click, only the Cancel button is disabled: its label, dialog title and subtitle stay unchanged until the
command and cleanup have stopped. The dialog then closes and its pop-up reads **Cancelled**, the one title every cancelled job's window shows.
The Jobs card, status filter and job log classify it as **cancelled**, separately from a failure. A rejected request stays visible
and Cancel can be retried. Cancelling never restarts the panel or stops unrelated processes.

Completed source advances are not rolled back. If checkout was interrupted, its immutable journal and original
index remain recoverable; choose **Update** again before running/building from that checkout. Retry checks recorded
source bytes, preserves outside edits and finishes the safe fast-forward. Build/setup retry markers remain until
preparation succeeds. Fresh build workers stop their current command and finish normal lock/failed-receipt cleanup;
an unresponsive worker is forcibly stopped after a bounded grace period. If a foreign or leftover lock remains,
verify its owner stopped and inspect the preserved state instead of blindly deleting it or resetting local work.
Desktop prerequisite installation is not made cancellable by this maintenance action.

### Repository-owner tracking cleanup

The shared workspace template ignores personal panel/plugin settings and transient write files, but deliberately
keeps authored project sources and curated dependency locks versionable. Ignore status is not the updater's safety
mechanism and does not untrack an existing file. In a separately approved private-repository task, the owner should:

- Stop tracking personal `xrb-plugins.json` and `xrb-panel.json`; add anchored ignores and their write lock/temp patterns.
  Keep any reviewed shared defaults in manifests or a separate example file, not personal settings.
- Ignore `/projects/Unsorted/`, `/projects/unsorted/` and `/projects/.gitkeep` when these are installation-only paths;
  retain deliberately authored/versioned projects and opt local projects into version control explicitly.
- For a dynamic panel-managed dependency graph, keep a regenerable root lock local, optionally with a separate
  versioned seed and documented explicit regeneration. For a curated graph, keep its lock versioned and isolate
  user-project package preparation. Neither choice changes core's frozen-lock policy.
- Back up and verify affected local files/projects before any tracking-removal migration, then preserve/restore
  and verify the personal copies. A deletion commit alone is not a safe migration for older clients. Work only
  in the owner's assigned task clone, not the person's live checkout. New Update already protects these paths
  through such a removal, so tracking cleanup is not a prerequisite for safe Update.

Loaded plugin services are not a prerequisite for Git recovery: stale JS, missing runtimes and restart-required
service discovery do not veto either repository's attempt. Active plugin mutation/consumption, settings writes,
cache maintenance, desktop setup, Hands capture, another job or panel shutdown still exclude Update.
Pressing Update while an app runs or starts, or while a Debug test prepares or runs, is not refused: the panel fetches
origin at once, shows **Update waiting** in the status bar and moves nothing the app uses (no checkout, install or
rebuild). When the app or test stops, the rest of Update runs by itself and the panel restarts as usual; the next Run
uses the new core. A Debug test also keeps Restart and Rebuild unavailable with the running app's reason until it ends. Queueing it opens no dialog; a later held conflict offers Details for review.
After the desktop-busy check, Update reserves its job synchronously before any status/Git await; native launches,
browser previews and a second Update honor that reservation. An older status read drains first; later status
requests reuse the cache while Update runs (before the first snapshot they return only the updating flag).

After pulling, Update runs these visible steps:

- Workspace LFS: `git lfs fetch origin <captured-commit>` before checkout, honoring clone fetch exclusions. Core
  requires LFS only if its fetched tree uses LFS. A failed download leaves that repository's HEAD unchanged.
- Changed public dependency inputs: a fresh `node tools/panel-bootstrap/update-setup.mjs` runs the exact pinned pnpm
  manager with `install --frozen-lockfile --ignore-scripts --ignore-pnpmfile`, disabled user/global npm config and a
  sanitized environment. It validates the same public graph and permissions as shortcut setup; local `.npmrc`,
  unsupported graphs, network/lock/manager failures require explicit recovery. Private JS packages are not installed.
- Native builds: a fresh `node packages/control-panel/src/update-rebuild.ts --workspace=<selected-workspace>` loads
  the fetched recipe, checks host freshness and runs the existing CMake configure/build Release path for plugins,
  plus the host only when missing/outdated. Existing tool discovery is reused; no native prerequisites are silently
  installed. No native tests are run by Update.

The output retains each repository's full before/after commit, even after setup/build failure. Completed pulls are
not rolled back. Pending markers under each repository's Git metadata cause the next Update to retry setup/build
at an unchanged HEAD; markers clear only after that work succeeds. A separate dependency receipt records the
fingerprint of public inputs last successfully installed, independently of the pending update's original commit.
It is invalidated before installation and only renewed after success, so reverted dependency inputs on a later
retry are prepared again even when they match the original commit. Missing receipts are conservatively prepared.
Follow-up records name completed, failed and deferred steps. A workspace source refusal does not defer frozen core
setup, bundled-component preparation or core host/bundled-plugin builds. Only workspace-plugin work consuming that
source is deferred. A core refusal can defer workspace builds that need its SDK. Reuse of native work checks the
existing native receipts, input freshness and actual host/plugin outputs through the fresh post-pull recipe in the
canonical selected workspace. Commit-only Update receipts in core Git metadata are not trusted: building workspace
A cannot prove that workspace B has a host or plugins. Missing or stale output is rebuilt, including a missing host
on a workspace-scoped retry. Component readiness is also rechecked; no source refusal undoes another source's pull.

A successful panel Update that changes loaded code restarts the panel in place when idle. **Restarting** stays in the status bar until the replacement finishes its plugin work and the active page has loaded its tabs and platforms.
If an app is running, **Restart now** confirms stopping that app to restart; **Later** dismisses the notice and
leaves the app running. Restart still happens after Stop, even if you reload or navigate away. Neither automatic
restart nor that confirmation interrupts blocking maintenance. If workspace plugins need the fresh panel after a
core update, only that checked work continues automatically after restart on the same panel address and revisions.
If the address or sources changed, or that step fails, **Update** checks the current sources and retries unfinished
work without restarting for revisions the panel already loaded. If automatic restart fails, the notice stays visible: choose **Restart** if the old
panel still answers, or relaunch using the same shortcut or command if it exited. Terminal Update reports the
activation needed but does not restart a running panel.

The completed dialog has one overall title, one short line per repository (seven-character revisions or already
up to date, plus any refusal/defaults notice) and at most one next-action line naming deferred work and activation.
It does not repeat the full-hash job tail. **View job** retains full before/after revisions, step output, skipped
upstream-default inspection guidance and one terminal result; CLI and failed-job handling do not replay that record.

Older panels with the workspace-only Update implementation cannot install this fix by pressing their Update button:
they never fetch core. For the first upgrade only, inspect and preserve core local work, manually fetch its remote
default branch and fast-forward a safe matching local branch, then restart the panel (the shortcut can repair public
app dependencies). If the old upstream was removed, safely select the new default first rather than repeatedly
pulling the removed branch. Subsequent Update runs use the two-repository behavior above.
