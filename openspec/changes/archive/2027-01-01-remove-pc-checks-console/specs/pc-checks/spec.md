## MODIFIED Requirements

### Requirement: A check runs the app through the control panel

A check that runs an app SHALL find the control panel on its usual ports, opening XR Build when none answers. Without an app chosen in the test it SHALL run the app the panel is running, else the one it ran last, else ask. It SHALL leave saved settings as it found them, name each step and say when to move a hand. An app whose Run platform is not Desktop SHALL run on Desktop, with its platform put back when the check ends.

#### Scenario: App from the panel

- **GIVEN** XR Build ran an app earlier and runs none now
- **WHEN** the person starts the hands check in Debug Tests without choosing an app
- **THEN** the check runs that app with its saved Run settings and logs which app ran and why

#### Scenario: Sync switched for one run only

- **WHEN** the sync check switches Sync render with tracking on, then off
- **THEN** it switches it for that run only and the app's saved setting is unchanged

#### Scenario: App whose Run platform is Headset

- **GIVEN** an app whose Run platform is Headset
- **WHEN** the person starts a check that runs it
- **THEN** the check saves Desktop as its Run platform, runs it, and saves Headset again when the check ends, whether it finished or stopped, and the log says both

#### Scenario: Platform chosen during the check

- **WHEN** someone chooses a Run platform in the panel while the check runs the app on Desktop
- **THEN** the check keeps that choice when it ends and its log says so

#### Scenario: Check stopped during its run

- **WHEN** the person stops the check while it runs the app on Desktop
- **THEN** the check saves the app's original Run platform before it ends

#### Scenario: Panel that refuses the switch

- **WHEN** the panel does not save Desktop as the app's Run platform
- **THEN** the check stops before it starts the app and its log gives the panel's answer

### Requirement: The record check makes a recording for the hand benchmark

The record check SHALL close any app the panel runs and run the workspace's `pnpm bench:hands record` into a folder named after its log. During it the check SHALL prompt a still hand, slow moves and fast moves of half a metre per second or more, one third of the time each. Afterwards it SHALL log the folder's size and that the recording stays on the PC.

#### Scenario: Prompts across a 20-second recording

- **WHEN** a 20-second recording runs
- **THEN** the check asks for a still hand from 0 s, slow moves from 7 s and fast moves from 14 s

#### Scenario: Workspace without the recorder

- **WHEN** the panel's workspace has no `bench:hands` command
- **THEN** the check stops before opening the cameras and its log says why

#### Scenario: Hand tracker without its bench exe

- **WHEN** `XRB_TRACKER_BENCH_EXE` names no existing file and the workspace's `plugins/input-tracker/bin` has no `input-tracker-bench.exe`
- **THEN** the check stops before asking the person to record, makes no recording folder, and its log says to use Update, then Rebuild in the panel to rebuild the hand tracker

### Requirement: The eyewidth check compares Eye width Full and Panel in one run

The `eyewidth` check SHALL start the app once and switch Eye width to Full, then Panel, for that run only, holding each for 40 s while sampling page fps, hand tracking fps and the drawn eye size. It SHALL then keep Panel on screen and ask what the person sees, and write both readings, their difference and the answer into one log.

#### Scenario: Both widths in one run

- **WHEN** the person runs the eyewidth check in Debug Tests
- **THEN** the app runs at Full for 40 s and at Panel for 40 s with no setting switched by hand, the app's saved Eye width is unchanged, and the log gives page fps, hand fps and drawn eye size for each

#### Scenario: Comparing before answering

- **GIVEN** the readings are done and the app shows Panel
- **WHEN** the person presses Enter alone, then types what they saw
- **THEN** the app switches to Full, the typed answer ends the check and the log records it with the Eye width on screen

#### Scenario: Display that shows each eye whole

- **WHEN** the page reports a shown eye width that is not below its page eye width
- **THEN** the results say Panel draws the same as Full on that display

#### Scenario: Unattended run

- **WHEN** no person is there to answer the check's questions
- **THEN** it asks nothing and the results say the question was not asked

### Requirement: The turn check compares the tracker's turn wait off and on from one recording

The `turn` check SHALL record the cameras as the record check does, then run the workspace's `pnpm bench:hands turn` on that recording for TensorRT and CUDA, each with the tracker's turn wait off, then on, with Sync render with tracking on at Render 45, Tracking 60 and Rate step 10. It SHALL write into one log the comparison table, each run's rates and turn wait totals, and whether the wait helps on each engine.

#### Scenario: Every variant from one recording

- **WHEN** the person runs the turn check in Debug Tests
- **THEN** the check records the cameras with the still, slow and fast prompts, runs `bench:hands turn` on that recording for TensorRT and CUDA with nothing switched by hand, and the log gives the table, a line per run with tracking fps, page fps and turn wait totals, and the verdict per engine

#### Scenario: Host or hand tracker needs Rebuild

- **WHEN** the panel reports the host is not built, or a hand tracker plugin build older than its source
- **THEN** the check stops before opening the cameras and its log says to press Rebuild in the panel

#### Scenario: Hand tracker without its bench exe

- **WHEN** `XRB_TRACKER_BENCH_EXE` names no existing file and the workspace's `plugins/input-tracker/bin` has no `input-tracker-bench.exe`
- **THEN** the check stops at its preflight step, before it closes any app or asks the person to record, and its log says to use Update, then Rebuild in the panel to rebuild the hand tracker

#### Scenario: Bench exe found

- **WHEN** `XRB_TRACKER_BENCH_EXE` names an existing file, or the workspace's `plugins/input-tracker/bin` holds `input-tracker-bench.exe`
- **THEN** the preflight logs that file and the check goes on to record

#### Scenario: Workspace that cannot replay

- **WHEN** the workspace's `bench:hands` has no `turn` command, or Ascendis has no build
- **THEN** the check stops before opening the cameras and its log names the step to take

### Requirement: The tune check compares every tracker setting from one recording

The `tune` check SHALL record the cameras once as the record check does, then run the workspace's `pnpm bench:hands` `turn`, `fresh` and `sweep --latency-variants` on that recording, switching every variant itself and using TensorRT and CUDA wherever the command takes an engine. The log SHALL end with one keep or change line per setting, with the numbers behind it and hand drops included, and a line saying whether the hand models ran on TensorRT.

#### Scenario: Every comparison from one recording

- **WHEN** the person runs the tune check in Debug Tests
- **THEN** the check records the cameras once, runs the three comparisons unattended, and the last lines of the log are the verdict line of each setting and the TensorRT line

#### Scenario: Command the workspace does not have

- **WHEN** the workspace's `bench:hands` has no `fresh` command, or its `sweep` has no `--latency-variants` option
- **THEN** the log says in plain words which comparison was not run and what to do, and the other comparisons still run and get their verdict lines

#### Scenario: One comparison stops

- **WHEN** a `bench:hands` call exits with an error
- **THEN** the log names the call and its last lines, and the other comparisons still run

#### Scenario: No replay command at all

- **WHEN** the workspace's `bench:hands` has none of `turn`, `fresh` and `sweep`
- **THEN** the check stops before opening the cameras and its log names the step to take

#### Scenario: Hand models fell back to CUDA

- **WHEN** a TensorRT replay reports that the hand models ran on CUDA
- **THEN** CUDA's readings decide each verdict and the TensorRT line says no, with the benchmark's note

### Requirement: The scene check compares Scene detail High, Medium and Low

The `scene` check SHALL run the app chosen in the test, Ascendis by default, at Scene detail High, Medium and Low for 40 s each, switching the level for that run only, and write one log with each level's rates, hand delay and GPU load and how much Medium and Low sped hands up against High. An app without a `sceneDetail` App setting SHALL end the check before the app starts.

#### Scenario: Scene detail levels in one session

- **WHEN** the person runs the scene check in Debug Tests
- **THEN** Ascendis runs at High, Medium and Low for 40 s each with no setting switched by hand, its saved Scene detail is unchanged, and the log gives page fps, hand fps, hand delay and GPU load per level and a verdict

#### Scenario: App without Scene detail

- **WHEN** the person runs the scene check in Debug Tests on Launcher, which declares no `sceneDetail` App setting
- **THEN** the log says Launcher has no Scene detail App setting, naming Ascendis as an app that has one, and the check starts and switches nothing

#### Scenario: No hand tracked at High

- **WHEN** hand tracking reports no rate at High
- **THEN** the verdict says there is none and to run the check again with a hand moving

### Requirement: The cameraview check compares tracking with the camera view off and on

The `cameraview` check SHALL run the app with the camera view off, then on, for 60 s each in its own run, switching the view for that run only, and log each run's page fps, hand fps and each camera's frames a second from the last 30 s of its hand timeline. Its verdict SHALL say whether tracking fps with the view on is within 5% of off and whether each camera gives 57 to 63 frames a second in both. The check SHALL stop before the app starts when a build needs Rebuild.

#### Scenario: Camera view off and on in one session

- **WHEN** the person runs the cameraview check in Debug Tests
- **THEN** the app runs with the camera view off, then on, for 60 s each with no setting switched by hand, and the log gives page fps, hand fps and each camera's frames a second per run and a verdict on tracking fps and camera frames

#### Scenario: Cameras card open during the view off run

- **WHEN** host.log of the camera view off run says the host streamed the camera images
- **THEN** the log says a Cameras card showed them, so that run is not a reading with the view off, and to close the card and run the check again

#### Scenario: App with no camera input

- **WHEN** the panel refuses to switch the camera view because the app has no camera input
- **THEN** the log says the app has no camera view to switch and to run the check with an app whose hands come from the hand tracker

#### Scenario: Hand tracker needs Rebuild

- **WHEN** the panel reports that the hand tracker build is older than its source
- **THEN** the check stops at its second step, naming the changed file and saying to press Rebuild, and starts no app

### Requirement: The present check compares the present option off and on

The present check SHALL start the app twice in one run with Sync render with tracking off, first with the host's present option off and then on, each with the hand timeline, and SHALL print for both the present call, present to sync, draw to paint, sample to sync, page fps, tracking fps and the display refreshes that repeated a picture, then a verdict. It SHALL change no saved setting and say not tested when the host did not take the option.

#### Scenario: Both variants in one log
- **WHEN** a person runs the present check in Debug Tests
- **THEN** one log holds both variants' readings side by side and a verdict, and two hand timeline exports sit beside it

#### Scenario: A host without the option
- **WHEN** the host's log has no line saying it presented at the next refresh for the option-on run
- **THEN** the verdict says not tested and names what to do

### Requirement: The headset check runs a Quest by cable and by Wi-Fi

The headset check SHALL exercise Headset Run with Dev server over cable and then Wi-Fi, preparing Wi-Fi before asking the person to unplug. It SHALL exercise a source edit and full reload in a disposable app without editing the person's project, and record both runs in one log. It SHALL stop with the reason when the device or runtime is not ready.

#### Scenario: Both connections in one log
- **WHEN** a person runs the headset check in Debug Tests with a prepared headset on the cable and unplugs it when asked
- **THEN** one log records cable, the unplug step, Wi-Fi, and the startup, update, reload and Stop outcomes for both runs

#### Scenario: No Quest
- **WHEN** no headset is ready over the cable
- **THEN** the check stops at its first step, names the reason and starts no app

#### Scenario: Device starts no immersive frame
- **WHEN** a launch or full reload times out without an immersive draw
- **THEN** the log names the missing result and the check does not report that connection as passing

### Requirement: The shake check compares the hand's paths to the screen by speed

The shake check SHALL start the app five times in one run, each for 60 s with the hand timeline, and change no saved setting: with no correction layer and Sync render with tracking off; with no layer and Sync on at Render 45, Tracking 60 and Rate step 10; and with Smoothing alone at Prediction 0%, 50% and 100% with Sync off. It SHALL print one table with a column per variant and no verdict.

#### Scenario: Five variants in one log
- **WHEN** a person runs the shake check in Debug Tests
- **THEN** one log holds the five columns and five hand timeline exports sit beside it

#### Scenario: What each column gives
- **WHEN** the log is read
- **THEN** each column has the hand tracker's wrist jitter by speed (bins 0 to 0.05, 0.05 to 0.15, 0.15 to 0.3, 0.3 to 0.5, 0.5 to 0.8 and over 0.8 m/s), the drawn wrist's jitter moving (over 0.3 m/s) and still, wrist steps, lag, the age of the pose a draw used at the sample and at the display target, refreshes that repeated a picture, page and tracking fps, the tracker's pass times and hands lost

#### Scenario: Layers set for one run
- **WHEN** a variant runs Smoothing at Prediction 50%
- **THEN** the panel's run-bound settings turn every other layer off and Smoothing on with that Prediction, and no saved preset is written

#### Scenario: A host without wrist records
- **WHEN** a hand timeline holds no tracker wrist
- **THEN** its column shows no jitter figure and the log says to use Update, then Rebuild

### Requirement: The installed-package check captures the installed Windows host

The installed-package check SHALL launch the selected packaged executable directly with its frozen configuration, without the control panel or changes by the check to app settings or cache. It SHALL wait up to six minutes for hand frames, then prompt for hand motion and record hand status. The standard report SHALL identify the executable and include only the installed host log attributable to that launch, in either supported storage layout.

#### Scenario: An installed package runs with its existing cache

- **GIVEN** a selected Windows package executable with a neighboring `app.json` and an existing hand engine cache
- **WHEN** the person starts `installed-package` and hand frames begin
- **THEN** the check runs that executable without using the panel or resetting the cache
- **AND** the check prompts the person to move a hand, records the hand status, and writes the executable identity and fresh `host.log` in one report

#### Scenario: Startup fails and an earlier host log remains

- **GIVEN** the installed data folder holds a `host.log` from a previous launch
- **WHEN** the new child exits before it produces an attributable host log
- **THEN** the report gives the failure and any new diagnostics without presenting the earlier log as evidence

#### Scenario: Tracking fails during startup

- **WHEN** the selected executable writes its startup log but the tracker fails before reporting hand frames
- **THEN** the report includes the tracker failure and the current host log, without claiming hand tracking ran

#### Scenario: Assigned domain

- **WHEN** an installed package has a frozen assigned domain
- **THEN** the report captures only the attributable log under its LocalLow domain and package ID

## ADDED Requirements

### Requirement: Debug Tests offers every PC check

Debug Tests SHALL offer each PC check by its command ID, with its parts and the platforms it runs on, and SHALL offer a check marked Debug-only there alone. No command-line script SHALL start a check; a new check SHALL be added to Debug Tests.

#### Scenario: Check found by command ID

- **WHEN** a person searches Cases in Debug Tests for `delay`
- **THEN** the Hand delay check is listed with its parts, and runs when the person presses Play

#### Scenario: Debug-only check

- **WHEN** a person opens Cases in Debug Tests
- **THEN** the Quest connection check is listed with its three steps, as are the other checks marked Debug-only

### Requirement: Each run leaves one log in its own folder

Each run SHALL write its log line by line as it runs, into the run's own folder under the Debug diagnostics, and Results SHALL offer it in one ZIP. Git SHALL ignore files named `pc-check-*` that a test run leaves beside the check folder. The log SHALL name the computer, Node.js, panel, workspace, app and core commit, then the steps, results, samples, panel lines and the run's `host.log`. Git SHALL ignore files named `pc-check-*` in that folder.

#### Scenario: Stopped check still leaves its log

- **WHEN** a check cannot reach the panel
- **THEN** the run ends stopped, and its log ends saying why the check stopped and to send the log

#### Scenario: Logs do not block Update

- **WHEN** a test run has left a log, a hand timeline export and a recording folder beside the check folder
- **THEN** Git reports none of them as untracked

## REMOVED Requirements

### Requirement: One script offers every PC check

Reason: the console script is removed; Debug Tests runs every check (its command ID is the same).

### Requirement: Each run leaves one log beside the script

Reason: the console script is removed; Debug Tests runs every check (its command ID is the same).

### Requirement: A stopped check keeps its reason in front

Reason: the console script is removed; Debug Tests runs every check (its command ID is the same).

