## ADDED Requirements

### Requirement: Duplicate a project from its row menu

The project row menu SHALL offer Duplicate for a live project with a valid manifest. It SHALL ask for the new name
like New project, copy the app into a new folder in the source's section of the project workspace, give the copy its
own name, package name and package identity, leave out build output, caches and signing identities, and refuse while
the source runs or has an active job.

#### Scenario: A workspace app is duplicated into its section

- **WHEN** the user chooses Duplicate on an idle workspace app in a section and enters a free name
- **THEN** a new project with that name appears in the same section and is selected
- **AND** its manifest name, `package.json` name and platform package title are the new name

#### Scenario: An embedded app is duplicated into the workspace

- **WHEN** the user duplicates an embedded app from the core section
- **THEN** an editable copy is created in the project workspace's section of the same name

#### Scenario: Per-app identities are regenerated

- **GIVEN** the source has a packaged platform identity and a publication route
- **WHEN** it is duplicated
- **THEN** the copy's package ID is derived from the new name, or empty when the packager declares no rule
- **AND** the copy has no packaging history and no publication route

#### Scenario: Build output and secrets are not copied

- **GIVEN** the source holds `node_modules`, build output, logs and a signing identity
- **WHEN** it is duplicated
- **THEN** none of them exist in the copy

#### Scenario: Authored files are kept and declared build output is not

- **GIVEN** a build-backed app with authored `config/`, `third_party/` and archive files and a generated entry folder
- **WHEN** it is duplicated
- **THEN** the authored files are copied and the declared entry folder is not

#### Scenario: A package ID another app uses gets a suffix

- **GIVEN** the ID derived from the new name is already used by another app for that platform
- **WHEN** the app is duplicated
- **THEN** the copy's ID gets a numeric suffix, and without packager metadata the copied ID is cleared

#### Scenario: An ID a build would derive is reserved too

- **GIVEN** another app stores no package ID, so its build derives one from its title
- **WHEN** an app is duplicated under a name that derives the same ID
- **THEN** the copy's ID gets a numeric suffix

#### Scenario: A retained identity of an unselected platform is cleared

- **GIVEN** the source keeps an ID for a platform it does not select, with no packager installed and no packaging history
- **WHEN** it is duplicated
- **THEN** the copy's ID for that platform is cleared and the section's other settings are kept

#### Scenario: A taken name is refused

- **WHEN** the entered name maps to a folder that another project already uses
- **THEN** the dialog stays open with "A project with this name already exists." and nothing is written

#### Scenario: A busy source is refused

- **WHEN** the source app is running or has an active job
- **THEN** the panel refuses the duplicate with a conflict and writes nothing

#### Scenario: Archived and broken projects offer no Duplicate

- **WHEN** the row menu opens for an archived project or one with a broken manifest
- **THEN** Duplicate is hidden

### Requirement: A created project shows at once

After New project or Duplicate succeeds, the panel SHALL list, select and draw the new project's detail pane and run
header from the server's create answer without waiting for the full project reload. While the server creates it, the
dialog's confirm button SHALL show progress.

#### Scenario: The detail pane is drawn from the create answer

- **WHEN** the server answers a New project or Duplicate request
- **THEN** the new project appears selected in its section with its detail pane and run header drawn at once
- **AND** the full project list reloads in the background

#### Scenario: The dialog shows progress

- **WHEN** the user confirms New project or Duplicate
- **THEN** the confirm button shows a spinner and "Creating…" or "Duplicating…" until the server answers

### Requirement: The status bar's Rebuild follows finished rebuilds live

The status bar SHALL re-evaluate whether Rebuild is needed when a Rebuild, Rebuild all, app Rebuild or Update job ends,
and hide or show its Rebuild label at once, without a page reload, from a freshly read list of apps out of date.

#### Scenario: An app Rebuild clears the label

- **WHEN** Rebuild shows because an app is out of date and that app's Rebuild finishes
- **THEN** the status bar hides Rebuild without a reload

#### Scenario: Rebuild hides while a rebuild runs

- **WHEN** a Rebuild, Rebuild all or app Rebuild is queued or running
- **THEN** the status bar does not show Rebuild until it ends, and then only if the fresh read still needs it, with no flash of the old state

### Requirement: Apps can show a close X

The panel SHALL offer Debug > Close button per app, off by default and saved with the app so its packages carry it. When
on, the app SHALL show a close X in the top-right corner of its view, in both eyes and for the mouse and hands, only where
it runs fullscreen in the native host; pressing it SHALL end the host process.

#### Scenario: A station build closes for the agent to restart it

- **WHEN** an app packaged with Close button on runs fullscreen and the user presses the X
- **THEN** the view fades out and the host process exits, so the station agent can start it again

#### Scenario: Not offered where closing cannot work

- **WHEN** the app runs in a browser or in a windowed desktop run with Close button on
- **THEN** no close X is shown

#### Scenario: Turning it off overrides the app's own default

- **GIVEN** the app's code turns the close X on
- **WHEN** the user switches Close button on and then off and runs the app fullscreen
- **THEN** no close X is shown

#### Scenario: A package that opens the published app carries the choice

- **GIVEN** a fullscreen Desktop package with Embed off, built after Close button changed since the last publication
- **WHEN** the package opens the published app
- **THEN** the close X follows the package's choice, carried in the address it opens

### Requirement: Restart is one continuous transition

A panel Restart SHALL keep its Restarting dialog visible from the moment it starts until the reloaded page is fully
ready, and SHALL NOT show a separate Loading state or a partly loaded page in between.

#### Scenario: Restarting gives way to the ready page

- **WHEN** the user restarts the panel and the new page's data is still loading after the reload
- **THEN** the same Restarting dialog stays up, no Loading card shows, and the dialog goes once the page is ready

### Requirement: The Perspective switch says what on means

The Desktop and Browser Run views SHALL label the camera switch Perspective and explain both projections in a tooltip.
It SHALL have no position labels beside it: on runs the perspective (3D) camera and off the orthographic (2D) one. Its checked
state SHALL match that meaning for assistive technology. The stored `flat` value and the 2D/3D run chips SHALL stay unchanged.

#### Scenario: On is perspective

- **WHEN** the Run view shows Perspective for an app that runs in 3D
- **THEN** the switch is on, with no label beside it, and looks like Fullscreen turned on

#### Scenario: Camera projection help

- **WHEN** the user hovers over the Perspective label or switch before or during a run, including on a 3D display
- **THEN** the panel tooltip explains in one sentence that on uses perspective camera projection and off uses orthographic (flat) projection

#### Scenario: Off stores the flat run

- **WHEN** the user turns Perspective off and reloads the panel
- **THEN** the switch is still off, the project stores `flat` as true and its run chip reads 2D

### Requirement: The Jobs count matches the Logs dot

The status bar SHALL show the number of active jobs beside Jobs as a small accent-coloured number with no badge behind
it, about the size of the red dot beside Logs and centred on the same line, so the two indicators match.

#### Scenario: A running job and an unseen error

- **WHEN** one job runs and an error waits unseen in Logs
- **THEN** Jobs shows a small blue 1 and Logs a red dot of about the same size, both centred on their label's x-height

### Requirement: Apps choose their rendering in Settings

The Settings card SHALL show a Render section for every non-headset app with Anti-aliasing and Render scale,
store them in the app's manifest only when they differ from the defaults, and carry them to every run and package.

#### Scenario: A choice reaches the next run

- **GIVEN** the user chose FXAA and 150% for an app
- **WHEN** the app runs in a browser or on the desktop, or is packaged
- **THEN** the run or package uses FXAA at render scale 1.5

#### Scenario: Defaults are not stored

- **WHEN** the user sets Anti-aliasing back to Auto and Render scale to 100%
- **THEN** the app's manifest keeps no rendering setting

### Requirement: Rebuild refreshes a workspace app's core copies

Rebuild of a workspace app SHALL first bring every copy of the core runtime and component libraries that differs from
this core to this core's version, log what changed and then build. A copy holding the app's own changes SHALL be moved
to a timestamped backup beside it first, and the log SHALL name the changed files and the backup.

#### Scenario: A stale copy is refreshed

- **GIVEN** a workspace app whose `runtime/` is an unedited copy from an older core
- **WHEN** the user chooses Rebuild
- **THEN** `runtime/` matches this core's runtime, the job log says what changed, and the app is built with it

#### Scenario: An edited copy is backed up and replaced

- **GIVEN** a workspace app whose `runtime/` holds a change of its own
- **WHEN** the user chooses Rebuild
- **THEN** the old copy is moved to `runtime.backup-YYYYMMDD-HHMMSS/`, `runtime/` matches this core's runtime, the job
  log names the changed files and the backup, and the app is rebuilt

#### Scenario: The row menu has no separate replace command

- **WHEN** the user opens a workspace app's row menu
- **THEN** it offers Rebuild and no Replace with core runtime entry

#### Scenario: Backups stay out of builds and copies

- **GIVEN** a workspace app holding a `runtime.backup-YYYYMMDD-HHMMSS/` folder
- **WHEN** the user installs, duplicates or packages the app
- **THEN** the backup folder is not installed, copied or packaged

### Requirement: Rebuild brings out-of-date workspace apps up to date

After its host steps, the status bar's Rebuild and Rebuild all SHALL run each workspace app's own Rebuild when its
core copies differ from this core, an install after a refresh is unfinished, or its browser output has no matching
build. Current apps SHALL be skipped with a log line, one app's failure SHALL NOT stop the others, and the job SHALL
end with a summary naming failed apps. The Rebuild indicator SHALL show when apps need it, except for copy differences
covered by an active dev link.

#### Scenario: Out-of-date apps are rebuilt and current ones skipped

- **GIVEN** one workspace app whose `runtime/` differs from this core and one that is current
- **WHEN** the user chooses Rebuild all in the status bar's More menu
- **THEN** after the host steps the first app's copies are refreshed and it is rebuilt, and the log says the second is
  current and skipped

#### Scenario: One app's failure does not stop the others

- **GIVEN** two workspace apps that need Rebuild, the first of which fails to build
- **WHEN** the Rebuild runs
- **THEN** the second app is still rebuilt, the log ends with a summary naming the failed app, and the dialog says
  which apps could not be rebuilt

#### Scenario: The indicator shows apps that need Rebuild

- **GIVEN** host and components that are current and a workspace app whose build output is out of date
- **WHEN** the status bar reads the panel's status
- **THEN** Rebuild shows as needed with the reason naming that app

### Requirement: Workspace dev runs follow shared core sources

With Dev server enabled, a panel-launched workspace Vite app SHALL use the panel checkout's sources for its declared
core runtime, UI Kit and component library copies and reload on changes to imported sources without Rebuild. The link
SHALL be scoped to that server and SHALL NOT modify the app's copies, configuration or core-copy record.

#### Scenario: An older copy and a transitive import

- **GIVEN** a workspace app with an older runtime and a component library that imports the UI Kit
- **WHEN** a browser or native dev run starts and the developer then saves an imported library or UI Kit source file
- **THEN** the app starts on current core sources and receives the edit by hot update or full reload without Rebuild
- **AND** the run log identifies the linked copies and the older files on disk stay intact

#### Scenario: Status follows the active link

- **WHEN** the panel reads status during a linked run
- **THEN** only differences in copies covered by that run are omitted from its Rebuild indication
- **AND** unfinished installs, stale output and other apps' reasons remain visible

#### Scenario: Stop and use the saved copy

- **WHEN** a linked server stops
- **THEN** its watches end and its copy differences count again without interrupting other servers
- **AND** runs with Dev server off, packages and publications still use the ordinary copy and Rebuild workflow

### Requirement: Render settings apply live during a run

While an app runs, its Render settings SHALL stay editable, each change SHALL be saved to the app at once, and the
running app SHALL apply it within about a second without a restart.

#### Scenario: Render scale changed during a run

- **GIVEN** an app running from the panel at render scale 100%
- **WHEN** the user picks 150% in the Render tab
- **THEN** the app's manifest stores 1.5 and the running app draws at 150% within about a second

### Requirement: The project list has one even gap

The project sidebar SHALL keep one gap, the card's inline inset, from the tab line to the first item, on both sides of
the cards and below the last item, identically in the Active and Archive tabs.

#### Scenario: Active and Archive match

- **WHEN** the user switches between Active and Archive
- **THEN** the space above the first item, beside the cards and below the last card or New project is the same in both

### Requirement: Named project sections remain usable when empty

Active SHALL show saved project sections in layout order, with a drop hint for an empty section. New section SHALL reveal the new or matching section. Section headings SHALL retain the standard compact heading style and spacing. Sections and presets SHALL use the same inline rename component. Section rename SHALL keep the heading's typography without shifting the heading or list.

#### Scenario: An empty destination

- **WHEN** a person creates a section and reloads before adding an app
- **THEN** the heading and drop target appear both immediately and after reload, and dropping an app there saves its placement

#### Scenario: Reusing a name

- **WHEN** New section matches an existing name ignoring case, even if all its apps were archived
- **THEN** Active reveals that section without duplication, an error dialog or unarchiving any app

#### Scenario: Editing in place

- **WHEN** a person renames a section
- **THEN** the text stays at its original position, the check or Enter saves, and the cross or Escape cancels
- **AND** the field aligns with both edges of the project cards and the rename hint stays hidden while editing
- **AND** the action buttons and icons have the same sizes, gap and right inset as in preset rename

### Requirement: A project moved to a section stays there or says why not

A project dropped into a section SHALL show there at once and be saved, including when an earlier section change is still being saved. A move the panel cannot make SHALL return the project to its section with a visible notice naming the reason. A project whose folder is an active delivery live folder SHALL keep its folder: moving, archiving it or renaming its section is refused.

#### Scenario: Two drops in a row

- **WHEN** a person drops one app into a section and a second one before the first save has finished
- **THEN** both apps stay in that section, their folders are moved and the placement survives a reload

#### Scenario: A live delivery folder

- **WHEN** a person drops an app whose folder holds an unexpired `.delivery-live` marker naming that folder into another section
- **THEN** the folder is not moved, the app returns to its section and a Not moved notice says it is a live delivery folder and until when

#### Scenario: A folder in use

- **WHEN** the operating system refuses to rename the app's folder because another program holds it open
- **THEN** the app returns to its section and the notice says another program is using the folder

### Requirement: Live run controls never flick back

While an app runs, a change to a live control (Perspective, Render, Mouse, a UI Kit setting) SHALL show at once
and stay, through every redraw, until the running app reports it. Only a refusal SHALL put it back, once, with the error.

#### Scenario: The view switch waits for the host without reverting

- **WHEN** the user turns Perspective off during a run and the host reports the old view a few more times before switching
- **THEN** the switch stays off in every frame, from the click until the host confirms

#### Scenario: A refused change reverts once

- **WHEN** the running host refuses the change
- **THEN** the control goes back to the run's value once and an error explains why

#### Scenario: A refused older edit never erases a newer one

- **WHEN** the user picks Glass then Hardware for one live UI Kit setting, the run accepts Hardware and refuses Glass
- **THEN** the setting shows Hardware, what the app keeps; a refusal puts back only its own setting, and only when no newer edit of it was sent

#### Scenario: A refused newer edit falls back to the older one still on the way

- **WHEN** the user picks Glass then Hardware, the run refuses Hardware while Glass is still pending, then accepts Glass
- **THEN** the setting shows Glass, Hardware, Glass, Glass in turn and never the value from before the edits

### Requirement: A desktop window starts with its app icon

The native host SHALL create a desktop app's window with the app's icon (its own, the generated default, or the host's
built-in blue sphere), handed over at launch, so its taskbar button never shows a blank placeholder first.

#### Scenario: The first frame shows the icon

- **WHEN** a desktop app starts from the panel or from its package
- **THEN** its taskbar button shows the app's icon from the moment the window appears, before the page loads

### Requirement: Live run settings are temporary for the run

A run SHALL start with the saved Perspective, Render and cursor values. A change to any of them while the app runs
SHALL reach that run only and SHALL NOT be saved; when the run ends the controls SHALL show the saved values again. A
display's reported mono or stereo state SHALL NOT change the run's camera choice.

#### Scenario: A 3D display that starts mono keeps Perspective on

- **WHEN** Perspective is on and the app starts on a 3D display that first reports mono
- **THEN** the switch stays on and the run keeps the Perspective camera

#### Scenario: Run starts with the switches as set

- **WHEN** Perspective is on, the app uses a 3D display with the Desktop3D preset and Dev server, and the user presses Run
- **THEN** the app starts with the Perspective camera, and both switches stay as set while it starts, runs and after Stop

#### Scenario: A change during the run is gone when it ends

- **WHEN** the user turns Perspective off and changes Render scale and Anti-aliasing while the app runs, then the run ends
- **THEN** the running app applied the changes, nothing was saved, and the controls show their pre-run values again

#### Scenario: A change still on the way at Stop is never saved

- **WHEN** the user picks FXAA during a run and the run ends before that change reaches the panel
- **THEN** the change is refused for the ended run and the app's saved settings are unchanged

#### Scenario: A reload during the run keeps the run's choices

- **WHEN** the user picks FXAA during a run, reloads the panel and then changes Render scale
- **THEN** the controls show FXAA after the reload and the run keeps FXAA with the new scale

#### Scenario: Live edits show the newest request

- **WHEN** the user picks Glass then Hardware for a live UI Kit setting and the run accepts Hardware while Glass is still pending
- **THEN** the setting shows Hardware and stays on it when Glass is answered

## MODIFIED Requirements

### Requirement: An open page shows that its panel stopped

When the panel stops and no restart/preparation is underway, the page SHALL show Session closed (muted icon, origin URL, no buttons/spinner) as a native button-less modal. The status bar SHALL stay the default bar, More alone with its actions unavailable. The page SHALL reload when the panel answers again; extension polling SHALL pause without error toasts.

#### Scenario: Panel process ends while a page is open
- **WHEN** a page is open and its panel's server stops, and no preparation answers on that address
- **THEN** within a few seconds the dimmed page shows Session closed with only its origin URL and no buttons, and the status bar shows only More, with no Restart, Rebuild, Update or Session closed item

#### Scenario: Closed dialog dismissed
- **WHEN** the person dismisses the button-less Session closed dialog with native Escape
- **THEN** the page stays readable, no custom focus trap runs, and the status bar still shows only More

#### Scenario: Panel comes back
- **WHEN** the panel answers again on the same address after Session closed was shown
- **THEN** the page reloads from it by itself without requiring a Reload button

#### Scenario: Brief interruption
- **WHEN** one status read fails but the panel answers the confirming read
- **THEN** no Session closed dialog shows

#### Scenario: Restart with no panel
- **WHEN** the person clicks Restart and neither the panel nor a preparation answers
- **THEN** the page shows Session closed instead of Restart failed with a network error

#### Scenario: Extension polling during closure
- **WHEN** a plugin request encounters a transient unavailable panel and the core marks the session closed or restarting
- **THEN** it shows no failed-fetch toast, pauses reads while closed, and resumes through existing recovery/reload without suppressing genuine plugin-operation errors

