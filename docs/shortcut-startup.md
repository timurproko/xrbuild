# Shortcut startup and automatic app setup

The ordinary **XR Build** and **XR Build Dev** shortcuts keep their existing destinations. After a pull or first checkout, a shortcut can install the public core's missing app dependencies before entering the panel server. You do not need to discover an install command or open a terminal.

## What you see

- A ready installation opens normally; an already responsive panel with the same core/workspace/projects is reused.
- If another XR Build core or workspace holds the selected port, startup requests its clean quit. An idle panel closes automatically with **Closing the other XR Build** progress. A busy panel shows its reason and offers **Keep it running** or **Stop and switch**; only Stop and switch confirms that quit.
- If another program holds the port, startup shows its process name and id with the same choices on one right-aligned row. Its spinner header and borderless log match Rebuilding/Updating, with a copy icon inside the log. Keep it running ends startup without stopping anything. Stop and switch ends only that verified listener, then starts the selected panel; the setup-continuation hint stays hidden throughout this switch, including after reloading the page.
- An XR Build panel that accepted quit but still holds the port after 30 seconds is forcibly closed. Ownership and process creation time are checked again before ending a process; a changed or unverifiable holder is left alone with an explicit error and Retry. A refused quit, such as active desktop setup, never enables this fallback.
- If setup is required, a browser page shows a modal using the Rebuild dialog's visual style. Like **Updating**, its title is **Starting** with the current step of four, and the line below names that step: **(1/4)** checks the panel port and app dependencies, **(2/4)** installs app dependencies, **(3/4)** starts the panel server and **(4/4)** opens the panel. A checkout whose dependencies are ready skips step 2. The output is live, not an estimated percentage. The modal appears before installation begins.
- On success, that same tab opens the verified requested panel. The temporary setup page is not a second application instance.
- A failure stays visible with its reason, output, **Retry**, **Copy log** and **Close**. Fix the reported problem and choose Retry; setup never loops automatically or falls back to changing the lockfile.
- Closing the browser tab does not cancel an active installation. Reopen the shortcut to return to its progress. Repeated shortcut clicks share setup rather than starting competing installs. Close/Escape inside active progress cannot silently interrupt it.

Listener identification reads the numeric Windows TCP owner tables for IPv4 and IPv6 directly. A fixed in-memory native signature and .NET APIs avoid a C# compiler and PowerShell module loading on the lookup path. Windows PowerShell gets 30 seconds to start, since a cold start on a busy PC can take over 10 seconds, and the lookup is still bounded to 10 seconds after that; stopping a holder still rechecks ownership and process creation time; unknown or changed owners are never stopped.

The setup log is under `%LOCALAPPDATA%\XRBuild\startup\startup-<checkout>.log`. The log's copy icon includes its exact location with the diagnostic output; the dialog does not display separate Core or Startup log path labels. It is bounded and sanitized; copied output excludes credential values. Server diagnostics before normal logging starts also appear here. Normal panel logging remains under `%LOCALAPPDATA%\XRBuild\logs\control-panel.log`.

After startup, a long-lived front owns the selected loopback port and forwards requests to the serving panel worker.
Restart prepares a replacement without opening plugin services while the current panel continues serving, then drains
requests and releases the old worker's services before activating the replacement. A preparation failure leaves the
current panel available and shows the existing Restart failed notice. If the old worker cannot release its services, the
replacement fails after the handover, or the worker ends at any other time, the front keeps the port and starts a fresh
worker once the old one has exited; a second such failure within a minute closes the panel. Update, Rebuild and changes to runtime files
wait during preparation; ordinary work can continue and holds the switch. A confirmed Restart cancels runtime-file work
at a safe boundary before preparation; already committed saves stay intact. If an in-place install or plugin setup is
running, Restart is accepted and starts preparing automatically once setup finishes. Project settings read on demand can
still be saved. Other confirmed work and live hand sessions stop at the switch. When a loaded front file changes,
Restart closes the front and silently launches a fresh process instead. Quit closes the front and its workers. During a warm handoff the front retains the public process identity used
by shortcut and snapshot checks.

## Scope and prerequisites

Only this selected public core's `packages/*` and `tools/*` graph is installed. Setup uses the exact `packageManager` pin with a frozen lock and lifecycle hooks disabled. It does not change tracked manifests/workspace declarations/lockfiles, install another checkout's packages, enable a private graph, build native code, fetch models or activate devices. Managed-tool dependency setup remains separate from optional user-workspace initialization.

A supported Node.js with built-in TypeScript support is required (22.18+ or a current LTS). Corepack must be available beside that Node installation. It may download the repository-pinned package manager into its normal user cache, with progress visible. The shortcut does not install Node, global tooling, shims or native SDKs. If the bootstrap cannot run or open its page, a native diagnostic gives the prerequisite/error and log location.

An unrecognized workspace graph, unsafe local package link or checkout-local `.npmrc` requires manual review; automatic setup will not inherit another install scope or arbitrary package hooks. Ambient package-manager routing/hook overrides and global/user npm configuration are not applied by the frozen install. Offline/network, write-permission, manager-version and lock mismatch errors remain explicit. If a pull changes inputs during setup, retry only once the checkout is stable.

If this core is already in use but needs dependency repair, close its existing panel first. Setup will not change dependencies underneath it or force a new restart. Panels from another workspace/core are never adopted: shortcut port switching follows the clean-quit and consent rules above. Terminal launches still refuse a mismatched panel instead of switching it. Distinct user/development modes serialize core setup but retain their own workspace/project/port selection.

The panel's explicit **Update** action is a separate maintenance operation: after safely advancing core, it reuses
this frozen installer in a fresh process when public dependency inputs changed. Update excludes other jobs in that
panel, reports setup failures and retained commits, and requires an explicit panel Restart to load changed code;
it does not use shortcut startup's responsive-panel reuse as proof that the new code is running.

## User workspace

The panel reads `XRB_HOME`, otherwise `%USERPROFILE%\.xrbuild`; a missing, empty or uninitialized folder is valid. Apps, Plugins and Settings open without Create your workspace or an automatic New project dialog. Available embedded apps remain visible. Browsing and startup do not initialize the selected folder or rewrite its editor configuration.

Confirming New project creates the missing standard package-workspace files, editor mapping and only the requested template app; Cancel/Escape creates nothing. Existing root files are preserved, and separate project repositories receive project-only scaffolding. Explicit settings, build and configuration actions may create their required user-owned storage lazily without generating a starter app. This user folder requires no Git clone or worktree. Explicit development workspace selection and repository dependency-install policies are unchanged.

## Development and recovery

In a fresh linked worktree without its own private `.xrbuild` clone, the repository-development shortcut and terminal
launch automatically prepare the existing isolated development snapshot, using the main workspace read-only as a
source. The dependency-free bootstrap probes that snapshot's identity and port (5192 unless overridden), not the
source workspace. The separate Preparing workspace (X/5) flow copies installed content and prepared runtimes, then
uses the existing readiness recipe inside the isolated home to prepare missing application/native output before opening
the panel. This explicit development step is separate from the public-core shortcut dependency bootstrap. Independent fresh checkouts configure `XRB_DEV_SOURCE`; missing configuration is explicit. Other
explicit workspaces, owned private clones and ordinary user launches keep their normal behavior. Snapshot settings
and runtime home are separate, Update is disabled there, and refresh is explicit. See [development snapshots](development.md#development-panel-with-an-existing-workspace).

No shortcut reinstallation is needed when an unchanged checkout path receives this update: its existing script entry point now enters the dependency-free bootstrap. Install or retarget Start-menu shortcuts only from a stable checkout, never from a disposable task worktree. CLI `pnpm panel` and `pnpm panel:repo` remain ordinary terminal commands and do not gain hidden GUI setup behavior.

The temporary UI binds to loopback only, uses a per-session capability and explicit route/asset allowlists, and accepts no arbitrary command or filesystem input. Unknown setup owners are not killed and stale coordination files are not automatically removed. Setup ownership is tied to the process; a Windows named-pipe rendezvous disappears when its owner exits.
