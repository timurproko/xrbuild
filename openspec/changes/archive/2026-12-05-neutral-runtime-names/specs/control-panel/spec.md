## MODIFIED Requirements

### Requirement: Development launch shows preparation in the browser

While the explicit development command prepares its snapshot, the panel address SHALL answer on loopback with a page in the panel's Loading style titled Preparing your workspace, with one line under it: the number of files copied, or the current step before any is counted. The page SHALL move into the panel when it is ready, keeping the requested path, and SHALL show the reason when preparation fails. It SHALL offer no actions and expose nothing but that progress.

#### Scenario: Panel address opened during preparation
- **WHEN** the panel address is opened while the snapshot is being copied
- **THEN** the page shows Preparing your workspace and one line with a file count that grows, ending with a period

#### Scenario: Preparation finishes
- **WHEN** the snapshot is ready and the panel starts on the same address
- **THEN** the open page loads the panel at the path it was opened with, without a manual reload

#### Scenario: Preparation fails
- **WHEN** preparation stops with an error while the page is open
- **THEN** the page shows Preparation failed and one line with that error and the advice to fix it and run the command again, in place of the progress, and stops waiting

### Requirement: Isolated development workspace launch

An explicit development command SHALL run this core with an independent copy of workspace plugins, settings, built native assets, prepared runtime generations of the regular user root and projects, stored outside any Git checkout by default. It SHALL preserve source files, Git state and existing panels, refuse Update in snapshot mode, and keep development settings and generated state local without automatic write-back.

#### Scenario: Existing workspace with installed integrations
- **WHEN** an isolated development panel is launched using an existing workspace
- **THEN** copied plugin/project entries and compatible installed assets are discoverable, and settings writes affect only the snapshot

#### Scenario: Prepared runtimes match a regular launch
- **WHEN** the regular user root holds prepared runtime generations, such as a hand-processing runtime or a tracker payload
- **THEN** the snapshot holds the same generations with only their receipt source bound to the copied plugin, and Run and Build verify them as a regular launch does, failing alike for a stale one

#### Scenario: Unsafe destination or links
- **WHEN** the destination overlaps its source or preparation encounters outside/cyclic filesystem links
- **THEN** preparation refuses without changing the source or replacing an existing snapshot

#### Scenario: Another panel is running
- **WHEN** the selected port is occupied
- **THEN** the development command refuses without stopping, switching or opening that panel

#### Scenario: Update requested
- **WHEN** Update is requested from a snapshot panel
- **THEN** it refuses before fetching, pulling or rebuilding either repository and directs the developer to explicit snapshot refresh

#### Scenario: Default snapshot location
- **WHEN** the development command runs without a snapshot location
- **THEN** it uses one snapshot per checkout under the user's home, outside Git, so plugins that refuse runtimes inside a repository run normally

#### Scenario: Snapshot inside a checkout
- **WHEN** an explicit snapshot location lies inside a Git checkout
- **THEN** the command still runs and warns that such plugins will not run there, naming the default location

#### Scenario: Native build the core cannot use
- **WHEN** a workspace plugin's native build was made by a core with another plugin SDK, or is failed or incomplete
- **THEN** preparation finishes with a warning naming the plugin, and the snapshot holds that plugin without its binaries so it is built in the panel, leaving the source unchanged

### Requirement: Locked surfaces while components are pending

While application components need a rebuild, Publish and Build SHALL stay visible and show "Locked until rebuild." in place of their content, with a Rebuild toast, instead of an error message. While a rebuild or update is queued or running, the Rebuild needed toasts SHALL stay hidden and return when it ends only if a rebuild is still needed.

#### Scenario: Plugin changed

- **WHEN** application components need a rebuild and Build is selected
- **THEN** Build shows "Locked until rebuild." and a toast offers Rebuild

#### Scenario: Rebuild already running
- **WHEN** a rebuild starts while Build shows "Locked until rebuild."
- **THEN** the Rebuild needed toast closes and does not reappear while the rebuild runs, and returns after it ends only if components still need a rebuild

## ADDED Requirements

### Requirement: Rebuild installs stale workspace packages

When the workspace's installed packages no longer match its lockfile or package manifests, the panel SHALL report that a Rebuild is needed, and an explicit Rebuild SHALL install them with the workspace's pinned package manager and then restart, so plugin packagers that need those packages load in this and every later snapshot of the workspace.

#### Scenario: Plugin packager gained a dependency
- **WHEN** a workspace plugin packager's dependency is in the lockfile but not installed and Rebuild runs
- **THEN** Rebuild installs the workspace packages, logs that step, and restarts the panel, after which the packager's platform is offered in Build

#### Scenario: Workspace without packages
- **WHEN** the workspace has no package manifest
- **THEN** Rebuild installs nothing for it

### Requirement: Finished progress dialogs end with Close

A progress dialog for a rebuild, update, build or prerequisite install SHALL show a primary Close button in its bottom row when the work succeeds, as its one action, and focus it. A failed or restart-required outcome SHALL keep its Retry or Restart action instead. The corner close button SHALL stay available in every state.

#### Scenario: Install succeeds
- **WHEN** a prerequisite install or a rebuild finishes successfully with the dialog open
- **THEN** the bottom row shows only a primary Close, which closes the dialog

#### Scenario: Restart needed
- **WHEN** a finished job needs a restart
- **THEN** the bottom row shows Restart as its primary action

### Requirement: Build dialogs show progress in their title

While a package build, source export, package setup or rebuild runs, its progress dialog SHALL show the progress its own recent output reports after the title, as the prerequisite installer does: the latest percentage, or the package pipeline stage as a step of four. With no recent report the title SHALL show no progress, and a finished job SHALL show none.

#### Scenario: Package build reaches a pipeline stage
- **WHEN** a running package build logs its verify stage
- **THEN** the dialog title reads Building package (3/4)

#### Scenario: Output reports a percentage
- **WHEN** the latest progress line of a running rebuild ends with (35%)
- **THEN** the dialog title shows (35%) after Rebuilding
