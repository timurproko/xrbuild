# Control panel delta

## MODIFIED Requirements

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

### Requirement: Development snapshot freshness and reuse

Ordinary development launches SHALL reuse snapshot files and settings without recopying workspace assets and warn when source plugins differ; they SHALL copy only prepared runtime generations that are new or re-prepared in the regular user root. Explicit refresh SHALL prepare current source content and retain the prior snapshot as a reported backup. Preparation and running launches SHALL exclude concurrent refresh, including through an in-panel restart.

#### Scenario: Relaunch unchanged snapshot
- **WHEN** a prepared snapshot launches without refresh
- **THEN** settings and asset files remain unchanged and no workspace or runtime payload is recopied

#### Scenario: Runtime prepared after the snapshot
- **WHEN** a runtime generation is prepared or re-prepared in the regular user root and the snapshot launches without refresh
- **THEN** that generation is copied into the snapshot and development settings stay unchanged

#### Scenario: Source plugin changes
- **WHEN** source plugin files are added, removed or changed
- **THEN** the command warns that the snapshot is stale and names the refresh flag without replacing development edits

#### Scenario: Explicit refresh
- **WHEN** explicit refresh is requested while the snapshot is idle
- **THEN** current source content is prepared, the old snapshot remains at a reported backup path and the refreshed copy starts

#### Scenario: Restart keeps the snapshot
- **WHEN** the development panel restarts in place
- **THEN** the launcher retains the snapshot lease and restarts the child with the same copied workspace and isolated home, without refreshing assets or settings

### Requirement: Embed stays usable during a platform save

The Build Embed toggle, labelled Embedded, SHALL stay enabled while a platform choice for the same app is being saved. A choice made during that save SHALL be shown immediately and SHALL be written only after the platform save completes, onto the saved manifest, so neither write undoes the other.

#### Scenario: Toggling during the save

- **WHEN** a platform save is pending and the person changes Embedded
- **THEN** the toggle shows the new value, no second manifest write starts until the platform save completes, and both the platform and the Embed value are then saved

## ADDED Requirements

### Requirement: Floating lists inside modal dialogs
A dropdown list or popover opened from a control inside a modal dialog SHALL show above that dialog and stay usable, as it does on the page.

#### Scenario: Add layer in the Hands dialog
- **WHEN** Add layer is opened in the Apps page's Hands dialog
- **THEN** its list of layers shows above the dialog and a layer can be chosen

### Requirement: One press starts Build
A single press on Build SHALL disable Build and open the build dialog at once, also right after a field that saves on blur was edited or while a packager last known ready is checked again; the build SHALL wait for those and use the value just entered.

#### Scenario: Package title typed before Build
- **WHEN** a package title is typed and Build is pressed once
- **THEN** the build dialog opens and the new title is saved before the package is requested

#### Scenario: Build pressed while the packager is checked again
- **GIVEN** the packager answered ready before and its status is being checked again
- **WHEN** Build is pressed once
- **THEN** Build disables and the build dialog opens at once, and the package is requested only after the check answers ready

### Requirement: Progress dialog subtitle
A progress dialog's subtitle SHALL be one line cut with an ellipsis, with its full text as the tooltip and in the job log; Update results MAY keep one line per repository.

#### Scenario: Long failure reason
- **WHEN** a build fails with a reason longer than one line
- **THEN** the dialog subtitle shows its first line with an ellipsis and the log below shows the whole reason

### Requirement: Plugin dependency installs need a restart
When a loaded plugin package's installed dependencies change, the panel SHALL report that a restart is needed and offer it, so a packager or publisher that failed for a missing dependency loads.

#### Scenario: Missing dependency installed later
- **WHEN** a platform's packager failed to load for a missing dependency and the dependency is then installed
- **THEN** the panel asks for a restart, after which the platform is offered for Build

### Requirement: Build prepares missing runtimes
Before packaging, Build SHALL prepare each runtime generation the package selects that is missing or fails its check, by running the owning plugin's exported runtime preparation in the Build job, and SHALL check the result before staging. A runtime without a preparation SHALL stay blocked as before.

#### Scenario: Tracker runtime never prepared
- **GIVEN** a hand-tracking app whose tracker runtime generation does not exist yet and whose plugin exports a preparation
- **WHEN** Build is pressed
- **THEN** the build log shows the runtime being prepared from files on this machine, and the package is built with it

#### Scenario: Prepared runtime already checks
- **WHEN** Build runs again with the generation prepared and unchanged
- **THEN** it is not prepared again

#### Scenario: Preparation leaves nothing usable
- **WHEN** the plugin's preparation finishes but the generation still fails its check
- **THEN** the build fails naming the runtime and the reason

### Requirement: Build folder names are not author fingerprints
The package check SHALL NOT use a build-configuration or output folder name (such as Release, Debug, x64 or dist) alone as an author fingerprint; the full protected root, its trailing pair and the nearest other distinctive folder SHALL still be checked.

#### Scenario: Supplier library names its own Release folder
- **WHEN** a reviewed supplier library contains its own build path ending in Release and the host output folder also ends in Release
- **THEN** the package check accepts the reviewed library, and still refuses a path under the host output folder

### Requirement: Opening a folder answers at once
Opening a folder or file in the shell from the panel SHALL NOT wait for plugin discovery, and its icon button SHALL show an Opening status pill at once, left of the icon, like the copy confirmation.

#### Scenario: Open package folder
- **WHEN** the person presses Open package folder
- **THEN** Opening appears left of the icon at once, and the panel asks the shell to open it without first scanning plugin sources, and the pill appears without a fade-in and stays steady about three seconds, through any redraw, before it fades out

### Requirement: Package list rows
Each row of an app's package list SHALL show the package file name and its size on one plain line without repeating the app title, a package that appears after the list was first shown SHALL animate into the list once, and a deleted package SHALL slide out the same way in reverse; a row's delete icon SHALL show only while the row is hovered or focused, and the list SHALL sit below the Build button.

#### Scenario: A build finishes
- **GIVEN** the Build tab lists an earlier package
- **WHEN** a new package of that app appears
- **THEN** it slides into the list showing its file name and size, the earlier row does not animate, and a later redraw does not replay it

#### Scenario: A package is deleted
- **WHEN** the person confirms deleting a package
- **THEN** its row slides out, the other rows stay, and the row is gone once the package is deleted

#### Scenario: No builds folder yet

- **GIVEN** a workspace with no builds folder
- **WHEN** the panel serves its pages
- **THEN** it creates no builds folder, and the list follows the folder once the first build makes it

#### Scenario: A package is removed outside the panel
- **WHEN** a package file is deleted from the builds folder in Explorer while the panel is open
- **THEN** its row slides out of the list without a reload

### Requirement: Packages carry the app's names
A Desktop package SHALL name its host after its package ID (<id>.exe), as a Station package does, and its frozen configuration app.json, so no file at the package root carries the tool's name, and the host SHALL read app.json beside it, falling back to xrb-app.json for packages built earlier.

#### Scenario: Extracting a Desktop package
- **WHEN** a person extracts a Desktop package
- **THEN** its root holds <id>.exe and app.json, package.json and README.txt name <id>.exe, and running it starts with the frozen configuration

#### Scenario: Naming the archive
- **GIVEN** a package whose title is Demo Tour, version 0.1.1 and fixed ID Demo
- **WHEN** it is built for Desktop, or for Station
- **THEN** its archive is Demo Tour-0.1.1.zip on Desktop and Demo Tour.zip on Station, and the Station row reads Demo Tour.zip · 0.1.1 · its size

#### Scenario: Renaming a Station app
- **GIVEN** a Station package was built with the title Demo and the title is now Demo Tour
- **WHEN** it is built again
- **THEN** its package ID, and the app the station manager files it under, is Demo Tour, not the ID saved by the earlier build

### Requirement: A focused field shows one ring
A focused text field and an open or focused dropdown SHALL show only their accent selection ring; hovering them SHALL NOT add the hover border or a second outline.

#### Scenario: Hovering a focused field
- **GIVEN** the Package version field is focused, or the Preset dropdown is open
- **WHEN** the pointer moves over it
- **THEN** it keeps one accent ring and shows no hover border or outer outline

### Requirement: A package version set by hand is kept
Build SHALL package the version the person set, also when it is lower than an earlier build that was deleted, and the next suggested version SHALL count on from it; only a version that a package still in the list carries SHALL be refused, offering the next free version.

#### Scenario: Building again after deleting a wrong build
- **GIVEN** 1.0.5 was built and deleted, and the person set the version to 1.0.0
- **WHEN** they press Build
- **THEN** 1.0.0 is packaged and the version becomes 1.0.1, while another platform's version stays as it was

#### Scenario: Typing a version
- **GIVEN** the Package version shows 0.1.3
- **WHEN** the person types 0.1.0 and the page redraws before they leave the field
- **THEN** the field keeps 0.1.0, and leaving it saves 0.1.0 for that platform

#### Scenario: Saving takes a moment
- **GIVEN** the person typed 0.1.0 into the Package version
- **WHEN** they press Enter and the save takes a moment
- **THEN** the field keeps 0.1.0 with a spinner on its right until the save lands, and never shows the earlier version

#### Scenario: The version is still in the list
- **GIVEN** packages 1.0.1 and 1.0.2 are in the list
- **WHEN** the person builds 1.0.1
- **THEN** the build is refused, offering 1.0.3, and confirming does not overwrite 1.0.1

### Requirement: Rebuild stays in the status bar
While Publish and Build are locked until a rebuild, the status bar SHALL show Rebuild, so it stays available after the Rebuild toast is closed.

#### Scenario: Closing the Rebuild toast
- **GIVEN** plugin services changed and Build shows Locked until rebuild
- **WHEN** the person closes the Rebuild toast
- **THEN** the status bar still shows Rebuild, and pressing it starts the rebuild

#### Scenario: Rebuild after plugin code changed
- **GIVEN** plugin code changed since the panel started
- **WHEN** the person presses Rebuild
- **THEN** the rebuild finishes and the panel shows Restarting and restarts by itself, without a Restart needed failure

### Requirement: The chosen platform answers hover
The chosen platform segment and a checked toggle pill such as Embedded SHALL answer hover with the same lighter fill as the selected app in the list, with an accent edge.

#### Scenario: Hovering the chosen platform
- **GIVEN** Desktop is the chosen platform
- **WHEN** the pointer moves over it
- **THEN** it takes the selected app's hover fill

#### Scenario: Hovering a checked toggle pill
- **GIVEN** Embedded is checked
- **WHEN** the pointer moves over it
- **THEN** it takes the selected app's hover fill

### Requirement: Job logs follow the latest output
Every log in a copy block (progress and setup dialogs, the console's Jobs) SHALL show every line its job holds, not only the last lines a job list sends, follow new output only while scrolled to its end, and while scrolled up SHALL show an arrow at its bottom that jumps to the latest output.

#### Scenario: Reading earlier build output
- **GIVEN** a build is writing its log
- **WHEN** the person scrolls the log up
- **THEN** it stays where they scrolled while lines arrive, an arrow shows at its bottom, and pressing it jumps to the latest line and following resumes

#### Scenario: Opening a running job
- **GIVEN** a build wrote its log while the console was closed
- **WHEN** the person opens Jobs
- **THEN** the job's log shows its latest output, without an arrow, and keeps following new lines

#### Scenario: A long setup log
- **GIVEN** a prerequisite install has written more lines than the job list sends
- **WHEN** the person scrolls its log up in the setup dialog or opens its card in Jobs
- **THEN** every line from the first one is there and the arrow offers the way back to the latest

### Requirement: Embedded answers one press at a time

While its own choice is being saved, the Embedded toggle SHALL show a spinner in place of its box and SHALL take no further press, so each press saves exactly once and a quick second press never flips the choice back.

#### Scenario: Pressing again during the save

- **GIVEN** the person unchecked Embedded and its save is still in progress
- **WHEN** they press it again
- **THEN** the toggle keeps spinning and shows unchecked, and after the save it stays unchecked with one manifest write made

### Requirement: Build offers Fullscreen per platform

Build SHALL offer a Fullscreen toggle beside Embedded for apps that run on the desktop display. On a platform whose packager declares that its packages always run fullscreen (Station) the toggle SHALL show checked and disabled. Elsewhere (Desktop) it SHALL be saved per platform, unchecked by default, and the package SHALL open fullscreen exactly when it is checked.

#### Scenario: Choosing Fullscreen for Desktop

- **WHEN** the person checks Fullscreen on Desktop and builds
- **THEN** the choice is saved for Desktop and the package's frozen configuration opens its window fullscreen

#### Scenario: Building for Station

- **WHEN** the person selects Station
- **THEN** Fullscreen shows checked and disabled, and the Station package opens fullscreen whatever the author last ran with

### Requirement: Install starts the prerequisite install at once

Pressing Install for a plugin's prerequisites SHALL start the install as soon as its plan is read, without a second Install press, when the plan needs no file from the person. The plan's lines (destination, what is downloaded, from whom, under which licence) SHALL stay at the top of the log above the install output. A cancelled or failed install SHALL offer Install again in the same dialog.

#### Scenario: Installing a runtime

- **WHEN** the person presses Install for a plugin whose prerequisites need no file
- **THEN** the setup dialog opens already installing, its log starts with the plan and licence lines, and no second Install press is asked for

#### Scenario: Cancelling the install

- **GIVEN** the install started at once
- **WHEN** the person cancels it
- **THEN** the dialog says the install was cancelled and offers Install, which continues where it stopped
