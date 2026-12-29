# Working on XR Build

Use this playbook when asked to start working on XR Build. The core is this repository. The main checkout's
`.xrbuild/` is a separate private Git repository, ignored by core. See [Private workspace](private-workspace.md).
The shared `change-delivery` skill governs delivery in both repositories.

## Start a session

1. Probe the main-checkout panel without changing it:

   ```bash
   curl --noproxy 127.0.0.1 --max-time 3 -fsS http://127.0.0.1:5181/api/ping
   ```

   Check that `app` is `ds-control-panel`, `repo` is the main checkout, and both `workspace` and `projects`
   point to its `.xrbuild/` root. A matching workspace alone isn't enough: the panel can serve apps from a
   separate project root. If all fields match, reuse it. **Never stop, quit or restart an already running
   panel on 5181.** Leave a mismatched panel or other listener alone and report the conflict. A timeout does
   not prove the port is free.
2. If the panel isn't running and 5181 is free, start it **from the main core checkout** with
   `XRB_PANEL_PORT=5181 pnpm panel:repo --projects=.xrbuild` (Git Bash). The explicit project root overrides
   `XRB_PROJECTS_HOME`. In a linked checkout without its own private clone, the script can start a snapshot
   instead. After launch, recheck all four `/api/ping` fields before giving the person `http://127.0.0.1:5181`.
3. Report the core checkout and workspace in use (5181 uses the live workspace, not a dev generation).
   For update availability, read `/api/update/available` on that panel and check `core.available` and
   `core.checkedMs`. If `core` is missing, or the result isn't current, say availability is unknown.
   Let the person choose **Update**. On 5181 it checks and fast-forwards, or moves past already-merged local commits in, the two repositories independently,
   preserves local project data, and rebuilds what is outdated. If needed, a successful Update restarts the
   panel when idle. See [Update and recovery](private-workspace.md#update-and-recovery).

## Use an isolated panel when needed

To try a different core checkout or test without writing to the live workspace, use `pnpm panel:dev --open`
from the core checkout you want to test. Its default address is `http://127.0.0.1:5192`. If that port is in
use, verify the workspace before reusing it; otherwise choose a free port with `XRB_PANEL_PORT`.

The first launch prepares a copy. Later launches reuse it, including its local settings. `pnpm panel:dev --help`
shows the group path under `~/.xrbuild-dev/`; the receipt and `/api/ping` identify the actual workspace in use.
Report that generation and its URL. **Update** is disabled in a snapshot. To adopt a newer source copy, update
it separately, quit only your own isolated panel and run `pnpm panel:dev --refresh --open`. Refresh selects a
new generation and does not carry forward edits in the old copy. Changes never write back to `.xrbuild/`.
See [Start a dev environment](development.md#start-a-dev-environment).

## Work on a live app

For live app work, the folder is `.xrbuild/projects/apps/<app>` in the main checkout, not its copy under
`~/.xrbuild-dev/`. Follow **Live folders** in the shared `change-delivery` skill. Only when live work has been
explicitly requested for that exact folder, use these commands from the private `.xrbuild/` checkout, replacing
`<app>` with its folder name:

```bash
delivery live on 'projects/apps/<app>' --for 8h
delivery live status 'projects/apps/<app>'
```

Before using **Dev server** and **Run** to see app edits, confirm the panel's `projects` root is the live
`.xrbuild/` as above, not another checkout with an app of the same name. Imported source changes can hot-reload;
for settings read at launch, **Stop** the app and **Run** it again when the person is ready. Don't restart the panel.

- Keep panel-managed files out of commits: `runtime/`, managed `libraries/` copies, `.app-core-copies.json`,
  `runtime.backup-*/`, library backups, and panel-written `package.json` changes. Keep generated assets
  (such as a rendered `icon.png`) and build output out too; don't confuse them with authored assets or dependencies.
- Keep standalone proof builds, captures and logs in the app's ignored `.artifacts/`, never in a commit.
  Give the build an absolute output path inside that folder (for Vite, `--outDir`).
- For visual or creative work, say what you propose before editing, then show captures of the result.

## End the session

Report committed, pushed, unpushed and uncommitted changes separately for core and the workspace. List open PRs,
remaining work and where to find proof. Stop only disposable app instances and panels you started for testing.
If the live folder is no longer needed, use `delivery live off 'projects/apps/<app>'` from `.xrbuild/`.
Leave the person's panel on 5181 running.
