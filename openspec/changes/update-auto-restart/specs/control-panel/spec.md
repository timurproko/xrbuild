## MODIFIED Requirements

### Requirement: Update completes setup and reports activation requirements

Update SHALL prepare changed public core dependencies through the pinned frozen hook-disabled setup, prepare required changed bundled services and rebuild required native output. Each follow-up SHALL depend only on sources it actually consumes. Failures SHALL preserve fetched commits and retain only unfinished work for retry. Results SHALL distinguish disk changes from loaded code and state pending work and required restart. After a successful Update that requires a restart, the panel SHALL restart in place automatically when it is idle; it SHALL NOT force a restart over a running app or active panel work.

#### Scenario: Public core dependencies changed

- **WHEN** an accepted core fast-forward changes required public app dependency inputs
- **THEN** Update runs the pinned frozen-lockfile install with lifecycle hooks disabled, streams its output and reports failure if dependencies cannot be prepared, even if workspace source update was refused

#### Scenario: Native rebuild required

- **WHEN** either repository advanced or has unfinished build work
- **THEN** Update rebuilds safe native plugins and the host when missing or outdated, without automatically installing native prerequisites or private JS packages; work requiring a refused source alone is deferred and named

#### Scenario: Panel activation

- **WHEN** core code or loaded workspace plugin code changed during an Update that succeeded and the panel is idle
- **THEN** the panel restarts in place and reloads the page without asking for a Restart click

#### Scenario: Panel activation while busy

- **WHEN** an Update that requires a restart succeeds while an app runs or other panel work is active
- **THEN** the panel does not stop that work and the result offers the existing in-place Restart control

#### Scenario: Panel activation after partial failure

- **WHEN** core code or loaded workspace plugin code changed during an Update that failed
- **THEN** the result preserves the Restart requirement and offers the existing in-place Restart control without automatically restarting

#### Scenario: Post-pull failure

- **WHEN** preparation or rebuild fails after one or both repositories advanced
- **THEN** Update reports the actual before/after commits, fails rather than claiming completion and retains resumable unfinished work without rerunning completed independent work unnecessarily

#### Scenario: Public service inputs changed

- **WHEN** Update pulls changed embedded service inputs
- **THEN** it prepares current public services before reporting that preparation complete, and names any remaining preparation or activation needed

#### Scenario: Retry at an unchanged commit

- **WHEN** service preparation failed after a successful pull and Update is retried at the same commit
- **THEN** it retries unfinished preparation and reports actual readiness instead of falsely claiming completion

### Requirement: Maintenance progress dialog actions

The maintenance progress dialog SHALL NOT offer View job. When a finished job needs a restart that was not performed automatically, the actions SHALL be Restart as the primary action and Close as a secondary action. Otherwise Close SHALL be the primary action, with Retry beside it where recovery applies.

#### Scenario: Update needs a restart

- **WHEN** an Update finishes, reports that a restart is needed and the panel did not restart automatically
- **THEN** the dialog shows exactly Restart (primary) and Close (secondary), plus the Autoclose toggle

## ADDED Requirements

### Requirement: Running app control in every header

While an app run started from Apps is starting, running or stopping, the header of every panel page other than Apps SHALL show that app's name and lifecycle status and a Stop button that stops it. Debug's background run and Hands sessions SHALL NOT be shown this way; they keep stopping when their page is left. While the app runs, a page's own idle Start and status SHALL be replaced by the app's control, except a live Hands session keeps its own Stop.

#### Scenario: Switching pages while an app runs

- **WHEN** an app runs and the person opens Hands, Debug, Cameras, Plugins or Settings
- **THEN** the header shows the app's status and an enabled Stop, and pressing Stop stops the app

#### Scenario: Debug background run

- **WHEN** Debug's background scene runs and the person leaves the Debug page
- **THEN** the run stops as before and no app control appears in other headers

### Requirement: Workspace plugin builds are shared between core checkouts

A workspace plugin's native build receipt SHALL record a fingerprint of what the plugin compiles against in the core: the plugin SDK headers and the pinned core dependencies, independent of line endings. A complete receipt written by another checkout of the core SHALL be valid when its fingerprint matches the current core; a receipt without a fingerprint SHALL still require the same core. Hand-mesh plugins, which build their own program through setup, SHALL NOT be judged by a native build receipt, and the host SHALL NOT query their folders for provider DLLs.

#### Scenario: Development worktree and main checkout

- **WHEN** a workspace plugin was rebuilt by a development worktree whose plugin SDK and pinned dependencies match the main checkout
- **THEN** both panels report the plugin valid and load the same build

#### Scenario: Plugin ABI differs

- **WHEN** the plugin SDK headers or pinned core dependencies differ between the checkouts
- **THEN** the other checkout reports the plugin build as belonging to another source until it rebuilds

#### Scenario: Leftover hand-mesh receipt

- **WHEN** a hand-mesh plugin has a native build receipt left by an older core
- **THEN** the plugin is not reported invalid because of it

### Requirement: Sidebar content fits its width

Sidebar stacks SHALL be one column as wide as the sidebar, so dropdowns, help text and sliders shrink or wrap instead of extending past its edge. A hand post-processing layer card in a narrow sidebar SHALL keep its title, layer switch and remove control on the first row and show Install and its state badge below.

#### Scenario: Narrow Hands sidebar

- **WHEN** the Hands Mesh tab shows a layer with Install and a Prerequisite badge in a sidebar narrower than its single-row header
- **THEN** no control extends past the sidebar and the Add layer and setting dropdowns span the sidebar width like the other tabs

### Requirement: Display offers only ready mesh layers

The Hands Display widget SHALL show the active mesh layer's choice disabled and unchecked, with a hint to install its prerequisites, while that layer still needs Install; the saved choice SHALL be kept for when the layer is ready. Workspace sidebar scrollbars SHALL sit in the sidebar's side padding, not over list items.

#### Scenario: Mesh layer needs Install

- **WHEN** the selected mesh layer shows Install and a Prerequisite badge
- **THEN** its Display checkbox is disabled and unchecked, the count includes only drawable choices, and Skeleton stays selectable

### Requirement: One run control per header

Each page's Start/Stop SHALL share one fixed-width control, centred in the header, with its lifecycle status, so the status no longer follows the maintenance labels and neither part moves as the state changes. Its captions SHALL be capitalised lifecycle words describing the run only (Ready before any run, Starting, Running, Paused, Stopping, Stopped, Failed, Busy and Cleanup); on Hands, tracking detail (Waiting, No hands, Stalled, Dropped) SHALL appear in the viewport's Display box, not in the run control, with an app or provider name only in the hover text, and the status SHALL be as wide as the longest caption with the caption centred. The status SHALL be coloured yellow while starting, green while running, red while stopping or failed and muted when idle, and the running app's dot in the Apps list SHALL follow the same status at the same moment, steady while running and blinking only while starting or stopping.

#### Scenario: Starting an app

- **WHEN** the person presses Start
- **THEN** the control's status reads starting in yellow, then running in green, without the control changing size or position, and the app's list dot follows the same colours

### Requirement: Restart keeps the page consistent

While the panel restarts, a page SHALL keep the plugin list it already loaded when a refresh is refused, and SHALL NOT report a request that the restarting panel refused or could not answer while its restart dialog is open.

#### Scenario: Restart from the menu

- **WHEN** the person chooses Restart and background refreshes fail while the new process starts
- **THEN** the page shows only the restart progress and reloads, without a Something went wrong dialog

### Requirement: Pause in the run control

Every run control SHALL have a Pause button between Start/Stop and the status, present at all times and enabled only while something runs. Pausing a native app or Debug run SHALL hold the page's animation-frame loop so the last frame stays on screen until Resume; the host SHALL keep the paused state for pages that reconnect, and a new or ended run SHALL never be paused. While a run is paused, its Debug cards on the Debug page and the app's Debug card SHALL hold their values, showing the newest values again on Resume. Pausing Hands SHALL keep its last hands drawn in the preview, still following Display changes, while acquisition continues. While paused the button SHALL stay pressed in, the status SHALL read paused in yellow, and the control SHALL respond on the click before the host confirms.

#### Scenario: Pausing a running app
- **WHEN** the person presses Pause while an app runs
- **THEN** the button shows pressed and the status reads paused at once, the app stops updating with its last frame visible, and Resume continues it

### Requirement: Cancel a running rebuild

While a host rebuild runs, its progress dialog SHALL offer Cancel, as prerequisite installs do. Cancel SHALL stop the build's whole process tree, start no further build step, and end the job as failed with the reason Rebuild cancelled, leaving native output and locks exactly as a failed build does. Other job kinds SHALL refuse Cancel.

#### Scenario: Cancelling a rebuild
- **WHEN** the person presses Cancel while the host rebuilds
- **THEN** the dialog shows Cancelling, the build processes end within seconds, the job reads Rebuild cancelled, and a later Rebuild works normally

### Requirement: Capitalised status captions

Header maintenance chips SHALL read Restart, Rebuild and Update, and every run status SHALL use the same capitalised style.

#### Scenario: Outdated panel
- **WHEN** the panel's server code changed after it started
- **THEN** the header shows Restart, consistent with Running or Ready in the run control

### Requirement: Rate widgets stay in the header

On Apps and Hands, the header's frame-rate and hand-tracking widgets SHALL stay visible beside the run control when nothing runs, reading a dash instead of disappearing, so the header keeps one layout.

#### Scenario: Nothing running
- **WHEN** no app or Hands session runs
- **THEN** the header still shows the fps and Hz widgets with a dash
