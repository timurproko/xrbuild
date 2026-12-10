## ADDED Requirements

### Requirement: Settings show what a run actually uses

A plugin's runtime setting MAY declare `inUse`: a pattern for its provider's hand status text and a short label containing `{1}`. An app's Hands section SHALL show that label after the preset status as a neutral chip with `{1}` from the selected value, and as a green chip with the reported value while a run reports matching status text; Settings SHALL show the reported label after the field's control during that run. Invalid declarations SHALL be rejected.

#### Scenario: Library version in use

- **GIVEN** the tracker's library setting declares what it reports when its library loads
- **WHEN** an app runs and the tracker reports the loaded library version
- **THEN** the Hands section shows that version as a green chip after the preset status, and Settings shows it after the library dropdown

#### Scenario: No run yet

- **WHEN** no app is running
- **THEN** the Hands section shows the selected library version as a neutral chip, and Settings shows no label after the field

### Requirement: Plugin settings store only chosen values

Saving a plugin's settings SHALL store only values that differ from each field's default. A value left at its default SHALL not be written, so a plugin that later changes that default applies the new default to everyone who never chose otherwise.

#### Scenario: Save with defaults

- **WHEN** a plugin's settings are saved with every field at its default except one
- **THEN** the settings file stores only that one value

#### Scenario: Plugin changes a default

- **GIVEN** a plugin's settings were saved while a field was at its default
- **WHEN** a later version of the plugin changes that field's default
- **THEN** the panel and launched apps use the new default

## MODIFIED Requirements

### Requirement: Setup is never a plain disabled button

While a packager's tools are first checked, the Build tab SHALL show its Setup button (Build when the platform was last known ready) disabled and busy, with a spinner after it and a tooltip reachable by keyboard saying why, and no separate hint line. A re-check of a packager last known to need setup SHALL keep Setup pressable, open the remembered checklist at once, and update it when the check lands.

#### Scenario: First check
- **WHEN** an app's packager tools are checked for the first time
- **THEN** the button reads Setup, disabled, with a spinner, its tooltip says Setup or Build is ready when the check is done, and no hint line shows

#### Scenario: Re-check after setup was required
- **WHEN** the person presses Setup while a re-check is still running
- **THEN** the checklist opens at once with the remembered steps and stays open when the check answers

### Requirement: Busy actions keep their label

A busy action button SHALL keep its label, be disabled and marked busy, with one spinner after the row's last button, so the row does not move. Publish, Update, Unpublish, Activate, Build and Setup SHALL follow this, also while a packager is first checked; a Delete from a version's menu SHALL show its spinner after the disabled Activate.

#### Scenario: Activate in progress
- **WHEN** the person activates a version
- **THEN** Activate keeps its label, the row's buttons stay in place and disabled, and one spinner follows the row

#### Scenario: Spinner placement
- **WHEN** a busy row shows its spinner, also after a Setup being checked, whose button and spinner share a tooltip
- **THEN** the spinner is centred on the row's buttons and follows the last one by the row's own gap

### Requirement: Run keeps the current tab

Pressing Run in the header SHALL start the app on the Run tab's platform and preset without moving the card off Build or Publish. A run from Build on a Build-only platform SHALL save the Run platform for the run, show the Build tab with its own platform and package fields throughout, show that platform's package version as the app's version, and give Build that platform back when the run ends. A run SHALL start only once every platform save in progress has landed.

#### Scenario: Run from Build
- **GIVEN** the Build tab shows a Build-only platform such as Station or Headset
- **WHEN** the person presses Run
- **THEN** the run uses the Run tab's platform, Build stays selected with its own platform, title and version during the run, the app shows that version while loading, and Build keeps that platform after the run

#### Scenario: Run from Publish
- **WHEN** the person presses Run on the Publish tab
- **THEN** the run starts and Publish stays selected

#### Scenario: Platform just chosen
- **WHEN** the person presses Run while a platform choice is still being saved
- **THEN** the run starts after that save and reads the platform the Run tab shows

### Requirement: Update completes setup and reports activation requirements

Update SHALL prepare changed public core dependencies through the pinned frozen hook-disabled setup, prepare required changed bundled services and rebuild required native output. Each follow-up SHALL depend only on sources it actually consumes. Failures SHALL preserve fetched commits and retain only unfinished work for retry. Results SHALL distinguish disk changes from loaded code, state pending work, and restart automatically only an idle panel.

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
- **THEN** the panel does not stop that work, shows one notice that it restarts when idle, and restarts in place by itself once that work ends, without reopening the dialog

#### Scenario: Automatic restart refused

- **WHEN** an Update that requires a restart succeeds and the panel refuses the automatic restart for a reason other than active work
- **THEN** the Update dialog reopens, says in one short line that the panel could not restart by itself and offers Restart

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

Job progress dialogs SHALL NOT offer View job and SHALL close through the corner X, which only hides the dialog while its job keeps running. While a job runs the only action SHALL be Cancel, shown from the first frame. When a finished job needs a restart that was not performed automatically, the action SHALL be Restart; after a failure Retry SHALL be offered where recovery applies.

#### Scenario: Update needs a restart

- **WHEN** an Update finishes, reports that a restart is needed and the panel did not restart automatically
- **THEN** the dialog shows Restart as its only button and the corner X, with no Close button and no Autoclose toggle

#### Scenario: Closing a running job

- **WHEN** a job is running and its dialog's corner X is pressed
- **THEN** the dialog closes and the job keeps running in Jobs

### Requirement: Update results are concise and detailed output is not repeated

A completed Update dialog SHALL show an overall outcome title, one short line per repository with seven-character before/after commits or already up to date and a refusal reason if any, and at most one next-action line. It SHALL expose Restart when required. Full revisions and step details SHALL remain in job output, with one terminal summary rather than copies appended by failure handling.

#### Scenario: Complete success

- **WHEN** all repository updates and required follow-up succeed
- **THEN** the title says Updated successfully, or Already up to date when nothing moved, and one line names only the repositories that moved with seven-character commits, omitting full hashes and command output

#### Scenario: Partial success

- **WHEN** core updated but a genuine workspace source conflict remains
- **THEN** the title says Core updated; workspace needs attention, names the conflicting paths on the workspace line and combines remaining recovery/restart guidance into at most one next-action line

#### Scenario: Local defaults retained

- **WHEN** upstream settings or a generated workspace lock were skipped to preserve local user data
- **THEN** the workspace line concisely names the skipped defaults, and at most one next-action line explains inspection/adoption together with any restart or deferred work

#### Scenario: Job and CLI failure output

- **WHEN** an Update fails through the panel job runner or terminal command
- **THEN** output contains one full per-repository revision record and one terminal result, with a short failure envelope instead of replaying the summary or restart sentence multiple times

### Requirement: Development snapshot freshness and reuse

Ordinary launches SHALL reuse snapshot files and settings without recopying assets, adopt changed source plugin code, warn only on changed plugin settings, and exactly copy only new or re-prepared runtime generations. Explicit refresh SHALL prepare current source content and retain the prior snapshot as a reported backup. Preparation and running launches SHALL exclude concurrent refresh, including through an in-panel restart.

#### Scenario: Relaunch unchanged snapshot
- **WHEN** a prepared snapshot launches without refresh
- **THEN** settings and asset files remain unchanged and no workspace or runtime payload is recopied

#### Scenario: Runtime prepared after the snapshot
- **WHEN** a runtime generation is prepared or re-prepared in the regular user root and the snapshot launches without refresh
- **THEN** that generation is copied into the snapshot and development settings stay unchanged

#### Scenario: Source plugin changes
- **WHEN** source plugin files are added, removed or changed and the snapshot launches without refresh
- **THEN** the snapshot's plugin code is replaced by the source plugin code, its native builds are rebound, and development settings stay unchanged

#### Scenario: Source plugin settings change
- **WHEN** the source plugin settings file differs from the one the snapshot was prepared from
- **THEN** the command warns that the snapshot settings are stale and names the refresh flag without replacing development edits

#### Scenario: Runtime copied exactly
- **WHEN** a prepared runtime generation contains lock-named or other transient-looking files
- **THEN** the snapshot copy contains every one of its files, so its recorded inputs still match

#### Scenario: Explicit refresh
- **WHEN** explicit refresh is requested while the snapshot is idle
- **THEN** current source content is prepared, the old snapshot remains at a reported backup path and the refreshed copy starts

#### Scenario: Restart keeps the snapshot
- **WHEN** the development panel restarts in place
- **THEN** the launcher retains the snapshot lease and restarts the child with the same copied workspace and isolated home, without refreshing assets or settings

### Requirement: Install starts the prerequisite install at once

Pressing Install for a plugin's prerequisites SHALL start the install as soon as its plan is read, without a second Install press, when the plan needs no file from the person. The plan's lines (destination, what is downloaded, from whom, under which licence) SHALL stay at the top of the log above the install output. A cancelled or failed install SHALL offer Install again in the same dialog.

#### Scenario: Installing a runtime

- **WHEN** the person presses Install for a plugin whose prerequisites need no file
- **THEN** the setup dialog opens already installing, with the spinner, an installing message and Cancel from its first frame and never an Install button, its log starts with the plan and licence lines, and no second Install press is asked for

#### Scenario: Cancelling the install

- **GIVEN** the install started at once
- **WHEN** the person cancels it
- **THEN** the dialog says the install was cancelled and offers Install, which continues where it stopped
