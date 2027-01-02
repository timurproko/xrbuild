# pc-checks Specification

## Purpose

Defines the checks that need the PC with the 3D display, hand tracker and cameras, which Debug Tests runs: how a check is chosen and run, and the log it leaves.

## Requirements

### Requirement: Debug Tests offers every PC check

Debug Tests SHALL offer each PC check by its command ID, with its parts and the platforms it runs on, and SHALL offer a check marked Debug-only there alone. No command-line script SHALL start a check; a new check SHALL be added to Debug Tests.

#### Scenario: Check found by command ID

- **WHEN** a person searches Cases in Debug Tests for `delay`
- **THEN** the Hand delay check is listed with its parts, and runs when the person presses Play

#### Scenario: Debug-only check

- **WHEN** a person opens Cases in Debug Tests
- **THEN** the Quest connection check is listed with its three steps, as are the other checks marked Debug-only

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

### Requirement: Each run leaves one log in its own folder

Each run SHALL write its log line by line as it runs, into the run's own folder under the Debug diagnostics, and Results SHALL show it in Output with the run's other text files. Git SHALL ignore files named `pc-check-*` that a test run leaves beside the check folder. The log SHALL name the computer, Node.js, panel, workspace, app and core commit, then the steps, results, samples, panel lines and the run's `host.log`. Git SHALL ignore files named `pc-check-*` in that folder.

#### Scenario: Stopped check still leaves its log

- **WHEN** a check cannot reach the panel
- **THEN** the run ends stopped, and its log ends saying why the check stopped and to send the log

#### Scenario: Logs do not block Update

- **WHEN** a test run has left a log, a hand timeline export and a recording folder beside the check folder
- **THEN** Git reports none of them as untracked

### Requirement: The record check makes a recording for the hand benchmark

The record check SHALL close any app the panel runs, asking first when a person is there, and run the workspace's `pnpm bench:hands record` into a folder named after its log. During it the check SHALL prompt a still hand, slow moves and fast moves of half a metre per second or more, one third of the time each. Afterwards it SHALL log the folder's size and that the recording stays on the PC.

#### Scenario: Prompts across a 20-second recording
- **WHEN** a 20-second recording runs
- **THEN** the check asks for a still hand from 0 s, slow moves from 7 s and fast moves from 14 s

#### Scenario: Workspace without the recorder
- **WHEN** the panel's workspace has no `bench:hands` command
- **THEN** the check stops before opening the cameras and its log says why

#### Scenario: Hand tracker without its bench exe
- **WHEN** `XRB_TRACKER_BENCH_EXE` names no existing file and the workspace's `plugins/input-tracker/bin` has no `input-tracker-bench.exe`
- **THEN** the check stops before asking the person to record, makes no recording folder, and its log says to use Update, then Rebuild in the panel to rebuild the hand tracker

#### Scenario: An app running at Play
- **WHEN** XR Build runs an app as Camera recording, a Turn wait test or a Tracker tuning test starts
- **THEN** the test asks whether to close that app so the person can save their work; Yes closes it and the test goes on, and No ends the test with the app still running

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

### Requirement: The pacing summary follows the host's states

The log's host pacing summary SHALL read pacing and Sync render with tracking lines whether the host names tracking rates in fps or in Hz, and SHALL start a new state at each Sync render with tracking line, each Eye width line the page logs and each camera images line the host logs. A check that runs the app more than once SHALL give each run's pacing under that run's name.

#### Scenario: Pacing per Sync and Eye width state

- **WHEN** host.log holds pacing reports in fps before and after a Sync render with tracking line and an Eye width Panel line
- **THEN** the summary gives the median page fps, tracking fps and pass time for each of those states

#### Scenario: Pacing before and after the camera images switch

- **WHEN** the host.log of the camera view on run holds pacing reports before and after a `camera images on` line
- **THEN** the summary names that run and gives the reports before the line and after it as two states

### Requirement: The turn check compares the tracker's turn wait off and on from one recording

Turn wait SHALL be a batch per inference engine, replaying the newest kept Camera recording listed in Prerequisites. It SHALL measure the wait off and on as separate cases under five minutes with Sync render at Render 45, Tracking 60 and Rate step 10. Each side SHALL keep its 60-second measurement, warm-up and cooling. The saved log SHALL show the table, rates, turn wait totals and verdict. Incomplete or out-of-budget measurements do not produce a verdict.

#### Scenario: Every variant from one recording
- **WHEN** the person runs a Turn wait test in Debug Tests with a Camera recording kept
- **THEN** the test records nothing, runs `bench:hands turn` on the newest kept recording for its engine with nothing switched by hand, and the log gives the table, a line per run with tracking fps, page fps and turn wait totals, and the verdict for that engine

#### Scenario: Host or hand tracker needs Rebuild
- **WHEN** the panel reports the host is not built, or a hand tracker plugin build older than its source
- **THEN** the test stops before it closes any app or replays, and its log says to press Rebuild in the panel

#### Scenario: Hand tracker without its bench exe
- **WHEN** `XRB_TRACKER_BENCH_EXE` names no existing file and the workspace's `plugins/input-tracker/bin` has no `input-tracker-bench.exe`
- **THEN** the test stops at its preflight step, before it closes any app, and its log says to use Update, then Rebuild in the panel to rebuild the hand tracker

#### Scenario: Bench exe found
- **WHEN** `XRB_TRACKER_BENCH_EXE` names an existing file, or the workspace's `plugins/input-tracker/bin` holds `input-tracker-bench.exe`
- **THEN** the preflight logs that file and the test goes on to replay

#### Scenario: Workspace that cannot replay
- **WHEN** the workspace's `bench:hands` has no `turn` command, or Ascendis has no build
- **THEN** the test stops before it closes any app and its log names the step to take

#### Scenario: No kept recording
- **WHEN** no Camera recording result keeps its recording
- **THEN** Prerequisites shows Camera recording with Run Camera recording first, and Play does not start the test

#### Scenario: An app running at Play
- **WHEN** XR Build runs an app when the test is about to replay
- **THEN** the test asks whether to close it, so the replays have the graphics card to themselves, and No ends the test before it replays

#### Scenario: Time or data runs out
- **WHEN** either case cannot finish within its time budget or cannot measure both sides reliably
- **THEN** it stops and the log says why no verdict was produced

### Requirement: The tune check compares every tracker setting from one recording

Tracker tuning in Debug Tests SHALL compare fresh frames off and on in one test per engine, replaying the newest kept Camera recording with `bench:hands fresh`. The log SHALL end with a keep or change line with the supporting numbers and, for the optimized engine, whether the hand models ran on it.

#### Scenario: Every comparison from one recording
- **WHEN** the person runs a Tracker tuning test in Debug Tests with a Camera recording kept
- **THEN** the test records nothing, runs its one `bench:hands fresh` call on the newest kept recording unattended, and the last lines of the log are the verdict line of each setting it compared and, for the optimized engine, the engine confirmation line

#### Scenario: Command the workspace does not have
- **WHEN** the workspace's `bench:hands` has no `fresh` command
- **THEN** Prerequisites lists bench:hands with Update for the test that uses it, and a test started without it stops before it closes any app, its log saying in plain words what to do

#### Scenario: One comparison stops
- **WHEN** the test's `bench:hands` call exits with an error
- **THEN** the test stops and its log names the call and its last lines

#### Scenario: No replay command at all
- **WHEN** the workspace's `bench:hands` has no replay commands
- **THEN** the test stops before it closes any app and its log names the step to take

#### Scenario: No kept recording
- **WHEN** no Camera recording result keeps its recording
- **THEN** Prerequisites shows Camera recording with Run Camera recording first, and Play does not start the test

#### Scenario: An app running at Play
- **WHEN** XR Build runs an app when the test is about to replay
- **THEN** the test asks whether to close it, so the replays have the graphics card to themselves, and No ends the test before it replays

#### Scenario: Hand models fell back to CUDA
- **WHEN** a TensorRT test's replay reports that the hand models ran on CUDA
- **THEN** the TensorRT line says no, with the benchmark's note, and the run reads incomplete for want of a TensorRT reading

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

### Requirement: A check records only once hand tracking runs

After a check starts the app, it SHALL wait up to 6 minutes for the run's hand tracking to run before it records, keeping the app open and logging each new status the hand tracker reports. It SHALL stop with the tracker's reason when hand tracking needs setup or fails. A check that records the hand timeline SHALL restart the app once when hand tracking ran 15 s or more after the app started.

#### Scenario: Hand models still building

- **GIVEN** the hand tracker reports that it is preparing its hand models on a first start
- **WHEN** a check has started the app
- **THEN** the check keeps the app open, logs the tracker's status once per new wording and records only after hand tracking runs

#### Scenario: Hand tracking fails

- **WHEN** the hand tracker reports that it needs setup or failed while the check waits
- **THEN** the check stops and its log gives the tracker's reason

#### Scenario: Late hand tracking with the hand timeline

- **GIVEN** a check that records the 60-second hand timeline
- **WHEN** hand tracking ran 15 s or more after the app started
- **THEN** the check restarts the app once and records from the new start, and a check without the hand timeline does not restart

#### Scenario: App without hand input

- **WHEN** the app's run has no hand input
- **THEN** the check records at once

#### Scenario: Hand tracking stops during a recording

- **WHEN** hand tracking does not run in a second of a recording
- **THEN** that second's sample in the log names the tracker's status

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

#### Scenario: The host preflight request fails

- **WHEN** the Camera view check cannot read the panel's host build information
- **THEN** the check logs why the preflight request failed and continues with the existing builds

### Requirement: The present check compares the present option off and on

The present check SHALL start the app twice in one run with Sync render with tracking off, first with the host's present option off and then on, each with the hand timeline, and SHALL print for both the present call, present to sync, draw to paint, sample to sync, page fps, tracking fps and the display refreshes that repeated a picture, then a verdict. It SHALL change no saved setting and say not tested when the host did not take the option.

#### Scenario: Both variants in one log
- **WHEN** a person runs the present check in Debug Tests
- **THEN** one log holds both variants' readings side by side and a verdict, and two hand timeline exports sit beside it

#### Scenario: A host without the option
- **WHEN** the host's log has no line saying it presented at the next refresh for the option-on run
- **THEN** the verdict says not tested and names what to do

### Requirement: The hand timeline summary gives the drawn wrist's steps

The hand timeline summary of `delay` and `sync` SHALL end with the drawn wrist's steps between consecutive draws of a hand that is not coasting, while the tracker's wrist moves faster than 0.3 m/s: the share along the direction of travel under half or over 1.5 times the true step, their root mean square error and the mean lag. The true path SHALL be the tracker's wrists, each the mean of the 7 poses centred on it within 70 ms, at each draw's display target.

#### Scenario: A stalled draw

- **WHEN** a hand moves 12 mm between tracker poses every 16 ms and one of 21 draws shows the wrist where the draw before it did
- **THEN** the summary gives `uneven 10%  step error 3.79 mm  lag 0.6 mm  n 20`

#### Scenario: Draws that give no step

- **WHEN** a drawn hand is coasting, moves slower than 0.3 m/s, or has no tracker poses of its own
- **THEN** its draws give no step

#### Scenario: An export without wrist records

- **WHEN** the export comes from a host built before wrist records, or holds no drawn wrist
- **THEN** the line says the host records no wrist and to use Update, then Rebuild, or that no hand was drawn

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

Hand shake by speed SHALL be two tests that start the app once per variant, each for 60 s with the hand timeline, and change no saved setting. Sync SHALL run no correction layer with Sync render with tracking off, then on at Render 45, Tracking 60 and Rate step 10. Smoothing SHALL run Smoothing alone at Prediction 0%, 50% and 100% with Sync off. Each SHALL print one table with a column per variant and no verdict.

#### Scenario: Five variants in one log
- **WHEN** a person runs All steps of both shake tests in Debug Tests
- **THEN** the Sync log holds two columns and the Smoothing log three, each with its hand timeline exports beside it, and each compares its variants with its first

#### Scenario: What each column gives
- **WHEN** the log is read
- **THEN** each column has the hand tracker's wrist jitter by speed (bins 0 to 0.05, 0.05 to 0.15, 0.15 to 0.3, 0.3 to 0.5, 0.5 to 0.8 and over 0.8 m/s), the drawn wrist's jitter moving (over 0.3 m/s) and still, wrist steps, lag, the age of the pose a draw used at the sample and at the display target, refreshes that repeated a picture, page and tracking fps, the tracker's pass times and hands lost

#### Scenario: Layers set for one run
- **WHEN** a variant runs Smoothing at Prediction 50%
- **THEN** the panel's run-bound settings turn every other layer off and Smoothing on with that Prediction, and no saved preset is written

#### Scenario: A host without wrist records
- **WHEN** a hand timeline holds no tracker wrist
- **THEN** its column shows no jitter figure and the log says to use Update, then Rebuild

#### Scenario: Only Smoothing needs the Smoothing layer
- **WHEN** Prerequisites lists what a shake test needs
- **THEN** the Smoothing test lists the Smoothing layer and the Sync test lists none

### Requirement: The hand timeline summary gives the hand tracker's wrist jitter by speed

Every hand timeline summary SHALL give, above its wrist steps line, the root mean square distance of each tracker wrist from the quadratic through the 7 poses around it, in mm with the number of wrists, for the speed bins 0 to 0.05, 0.05 to 0.15, 0.15 to 0.3, 0.3 to 0.5, 0.5 to 0.8 and over 0.8 m/s. A window spanning more than 140 ms SHALL give none.

#### Scenario: A hand moving at every speed
- **WHEN** the summary reads a timeline of a hand moving from rest to over 0.8 m/s
- **THEN** the line gives six readings that rise with speed

#### Scenario: A host without wrist records
- **WHEN** the export comes from a host built before wrist records
- **THEN** the line says the host records no wrist and to use Update, then Rebuild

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

### Requirement: The wake check reports only what the run log shows

Check 15, `wake`, SHALL let the headset sleep and press Play over the cable without touching the headset. It SHALL credit Play with a wake only from one attempt in the log written before the check's own Stop: the first power reading read as asleep, an acknowledged put-on, an awake reading, one launch, an admitted page and the sensor's hand-back, in that order. Page admission, a manual Enter and a confirmed draw SHALL be reported on separate lines.

#### Scenario: Headset read as awake before Play

- **WHEN** the panel did not read the headset as asleep at its first power reading, which it takes after Play
- **THEN** the result says waking was not exercised rather than that Play woke the headset

#### Scenario: Put-on not acknowledged

- **WHEN** the headset did not acknowledge the put-on, even if an awake reading follows
- **THEN** the attempt is not qualified and the result says a wake cannot be credited to Play

#### Scenario: Hand-back caused by the check's Stop

- **WHEN** the sensor was handed back only after the check stopped the run
- **THEN** the attempt is not qualified and the result says the hand-back came from the check's Stop

#### Scenario: Page opened by a retry or fallback

- **WHEN** more than one launch came between the awake reading and the admitted page, or the sensor was handed back before any page
- **THEN** the attempt is not qualified and the result gives that reason

#### Scenario: Manual Enter in the headset browser

- **WHEN** the admitted page was the headset browser's page
- **THEN** the result reports the page admission, that Enter was needed by hand, and the draw on separate lines

#### Scenario: Cable run ends early

- **WHEN** the cable run ends before the panel confirms a draw
- **THEN** the check stops and its results so far give the attempt as not qualified, no admitted page, and survival as not measured

### Requirement: The wake check reports the survival wait without claiming a sleep

After the panel confirms a draw, check 15 SHALL wait with the app open, at most 3 minutes, and report that wait, what adb read of the Quest's power, the run's phase and the frame lease. It SHALL NOT claim a sleep adb did not read, or that the app drew. A wearer's answer SHALL be kept apart and SHALL stay when the run ends afterwards. Survival SHALL be not measured only when the run ended during the wait or the check stopped before it.

#### Scenario: Run still going after the wait

- **WHEN** the run is still going after the wait
- **THEN** the result gives the wait, when adb read the Quest asleep or that it never did or that the check read no power, the run's phase and the frame lease, and gives the wearer's answer apart

#### Scenario: The wait ends a minute after the Quest reads asleep

- **WHEN** adb reads the Quest asleep during the wait with the app open
- **THEN** the wait ends a minute later, or at 3 minutes if that comes first, and the dialog counts the minute down

#### Scenario: Run ends during the survival wait

- **WHEN** the run ends during the survival wait
- **THEN** the result says survival was not measured and about when the run ended

#### Scenario: Run ends after the observation

- **WHEN** the run ends after the survival observation and the wearer's answer
- **THEN** the result keeps the observation and the answer and adds that the run ended afterwards

### Requirement: Selectable comparisons share one execution engine
The panel and CLI SHALL dispatch real checks through one registry. A check SHALL run its full ordered comparison or independently prepare a named part. A check SHALL NOT replace missing measurements or wearer observations with a pass.

#### Scenario: An independent later part
- **WHEN** a later part is selected before any other part
- **THEN** the engine prepares its prerequisites and runs only that part without requiring earlier results

#### Scenario: Full comparison
- **WHEN** all steps is selected
- **THEN** every required variant runs in order with automatic setting changes and one attributable report

#### Scenario: A stopped or stalled run
- **WHEN** preparation fails, the user stops, or a fresh frame fails to arrive
- **THEN** the engine records the stage, retires only owned work, and preserves unrelated settings and applications

### Requirement: The hand appearance check uses the app's Headset Hands preset

Check 20, `handlook`, SHALL have VR and MR parts. Both SHALL start the disposable copy in MR with Hands only and use the app's saved Headset Hands preset without naming one. The VR part SHALL return to MR before questions. Once the app draws, the test SHALL log the preset name locally, call the Quest's own hands Meta hands, and ask short questions about what that preset shows and a touch with each hand.

#### Scenario: Workspace without Hands presets

- **WHEN** the workspace lists no Hands presets and the app has none chosen
- **THEN** both parts run with the base default hands and the log names Default, without stopping for a missing preset

#### Scenario: No preset chosen for the app

- **WHEN** the workspace lists Hands presets and the app's Headset Hands tab has no saved choice
- **THEN** the run uses the first listed preset and the log names it

#### Scenario: Preset chosen for the app

- **WHEN** the app's Headset Hands tab has a saved preset
- **THEN** the run keeps that preset and the log names it, and no other preset is substituted

#### Scenario: Reference and observations

- **WHEN** a part runs with a preset that draws a hand mesh
- **THEN** its app draws before any question, and the wearer is then asked Open the Quest menu: do you see the Meta hands?, whether the wrist edge and the bent fingers are the same as the Meta hands, and whether a touch with the left and the right hand responds

#### Scenario: A skeleton preset

- **WHEN** a part runs with a preset that draws only a skeleton or joints, such as UI Kit's
- **THEN** the wearer is asked You should see skeleton hands: do they bend with your fingers?, then for a touch with each hand, and is not asked about the Meta hands or the wrist edge
- **AND** the part's result records the Meta hands and the wrist edge as not applicable, so the run can end done

#### Scenario: Meta hands not seen

- **WHEN** the wearer answers No to seeing the Meta hands
- **THEN** the part asks no comparison and the run reads incomplete, saying the Meta hands were not seen

#### Scenario: Quest menu over the running app

- **WHEN** the frame lease lapses while the wearer has the Quest menu open over the app
- **THEN** the step goes on to its next question and keeps its answers, and the lapse is not a failure

#### Scenario: Shareable reading

- **WHEN** the run's readings enter the shareable report
- **THEN** the preset appears only as a hashed identity and its name stays in the local log

### Requirement: The Quest connection check records the headset link in one Debug log

Debug Tests SHALL offer Quest connection as two tests, each into one log: Quest connection by cable with its Cable step, and Quest connection over Wi-Fi with its Cable after Wi-Fi and Wi-Fi steps, in that order or alone. The panel SHALL sleep, wake and read the Quest over adb itself, and SHALL NOT restart the adb server, reconnect a device beyond the badge's own refresh, or change a Windows device.

#### Scenario: Reads, sleep and wake
- **WHEN** a step runs
- **THEN** it reads the Run badge's status, the adb device list and the Quest's power every 3 s with serials and addresses replaced by labels; the panel waits up to 60 s for the Quest's own sleep before the sleep keyevent, and wakes it with the wake keyevent, then Meta's put-on broadcast with the sensor handed back, using the power button only as a fallback

#### Scenario: Four actions in All steps
- **WHEN** All steps of both Quest connection tests runs
- **THEN** the person acts four times: the Cable look in Quest connection by cable, then the unplug, the Wi-Fi look and the replug in Quest connection over Wi-Fi

#### Scenario: Only the Wi-Fi test needs Wi-Fi to the Quest
- **WHEN** Prerequisites lists the rows of a Quest connection test
- **THEN** Quest connection over Wi-Fi lists Wi-Fi to the Quest and Quest connection by cable does not

#### Scenario: Cable through idle, sleep, wake and Play
- **WHEN** the Cable step runs on a plugged-in Quest that remains off the head
- **THEN** the log tags every read with its leg, the panel sleeps and wakes the Quest, and the results say whether the badge left Connected while plugged in, read Asleep when power reported awake, and what slept and woke the Quest

#### Scenario: The Cable look
- **WHEN** Cable Play reaches the Quest and the Quest sleeps
- **THEN** the person puts the headset on and answers one Yes or No, and the log says from the panel whether the app drew and whether Enter was asked

#### Scenario: Unplug and replug are read
- **WHEN** the Wi-Fi step asks for the unplug or the replug
- **THEN** the step moves on by itself when adb shows Cable Disconnected or Connected, and asks Yes or No only when adb cannot be read

#### Scenario: Wi-Fi Play on a sleeping Quest
- **WHEN** the Wi-Fi step presses Play over Wi-Fi on an unplugged, sleeping Quest
- **THEN** the log records whether Play waited, woke the Quest and opened the app; the app then stays unworn for 30 s with the run phase, frame lease and power read every second before the person's look is asked

#### Scenario: A Cable miss after Wi-Fi with the cable in
- **WHEN** Cable reads Disconnected after a Wi-Fi Play in the Cable after Wi-Fi step while the cable stays in
- **THEN** the log places the miss before the Disconnected press, then records whether the press brought Cable back and whether Play then reaches the Quest

#### Scenario: The miss does not recur
- **WHEN** Cable reads Connected after the Cable after Wi-Fi step's Wi-Fi Play
- **THEN** the results say the miss did not recur and its cause and recovery are unverified

#### Scenario: A timed wait names what it observes
- **WHEN** a step waits for a set time or for a reading
- **THEN** the dialog shows the observation in progress in a few words with its time counting down, says nothing is needed from the person, and offers no buttons

#### Scenario: Instructions change with the Wi-Fi leg
- **WHEN** the Wi-Fi test moves from setup to unplugged operation and then recovery
- **THEN** the panel's instructions agree about when the USB cable stays in, comes out and goes back in

### Requirement: The live Pointer and Input test changes settings while the headset app runs

The Headset tests Live Pointer and Realistic models and Live Input SHALL run each step on a disposable Dev server copy over the cable. They SHALL change Pointer and Input only through the run's temporary settings, ask the wearer after each change and read the page's input counts and controller diagnostic from each question until its answer, keeping what the page showed in that window. One report per test SHALL hold every answer and reading.

#### Scenario: Realistic models from three heights
- **WHEN** the Realistic models step runs with Controllers only and Realistic models
- **THEN** it asks whether the models are in the hands and their trigger and buttons move, and whether the dot is round and on top from waist, chest and eye height, recording model load state, dot hit and dot-to-aim while each question is open

#### Scenario: Pointer changes without Stop
- **WHEN** the Live Pointer step runs
- **THEN** it turns the Controller switch off and on, sets Ray pointer's Mode to Controllers, Hands, both and None, changes the ray Colour, sets Dot's Mode to Controllers, Hands and None, and changes the dot Style, Scale and Colour while the app runs, asking after each whether the change is visible

#### Scenario: Saved values after Stop
- **WHEN** the Live Pointer step stops its run
- **THEN** it reads back the saved Input, Controller models, controller ray, Hand ray and Pointer values, reports any that differ from those it launched with, and reports whether the run's temporary settings are gone

#### Scenario: Input changes without Stop
- **WHEN** the Live Input step runs from Controllers only with Realistic models
- **THEN** it adds Hands, then removes and adds back Controllers while the app runs, asking what the wearer sees and recording the hands and controllers counts while each question is open

#### Scenario: A step selected by itself
- **WHEN** Live Input is selected before any other step
- **THEN** the test prepares its own copy and launch and runs only that step

#### Scenario: All steps of Realistic models and Live Input
- **WHEN** All steps of Realistic models and Live Input runs
- **THEN** it runs Realistic models, then Live Input, each on its own run, and asks none of Live Pointer's questions

### Requirement: The headset Render check changes Anti-aliasing and Render scale while one copy runs

Check 14, `render`, SHALL end with a part that starts one copy at the default Render values and, while it runs, changes Anti-aliasing to Off, Render scale to 150%, Anti-aliasing to On and Render scale to 100% for that run only. After each change it SHALL log the layer the page reports for it, with its size, scale and multisampling, and SHALL close the log with how many changes gave the session a new layer and whether Foveation stayed.

#### Scenario: The page still reports the old layer
- **WHEN** the first report after a change still names the earlier values
- **THEN** the check keeps reading until a report names the change and its layer's scale, for at most 10 seconds

#### Scenario: Every change reaches the layer
- **WHEN** each Render scale change gives a layer of a new size and each Anti-aliasing change gives a layer with the picked multisampling
- **THEN** the closing line says 2 of 2 for each and that Foveation stayed at its startup value

#### Scenario: A change does not reach the layer
- **WHEN** a change keeps the earlier layer size or multisampling, or Foveation changes
- **THEN** the closing line counts only the changes that reached the layer, and says Foveation did not stay when it changed

### Requirement: Live Pointer checks the dot on the tip of each ray

Live Pointer SHALL ask, once for a hand ray and once for a controller ray, whether the dot is on the tip of the ray after the wearer points at a button and leans back about 30 cm, with Yes and No answers and Other if the wearer sees different positions in each eye. Each reading of the page's controller diagnostic SHALL give the dot's drawn distance from its ray's tip beside its distance from the aim.

#### Scenario: Asked for a hand ray and a controller ray
- **WHEN** the Live Pointer step runs
- **THEN** it asks whether the dot is on the tip right after it asks about the hands' rays, and again right after the wearer picks up the controllers and points at a button

#### Scenario: A dot drawn away from its ray's tip
- **WHEN** the page draws the dot more than 5 mm from its ray's tip
- **THEN** the log line for that answer gives the drawn distance in mm and marks it wrong, even when the dot's distance from the aim reads 0 mm

#### Scenario: A hand ray with the controllers put down
- **WHEN** no controller has a ray and a hand's ray is on
- **THEN** the controller diagnostic reads the dot of that hand's ray

### Requirement: The headset VR and MR test measures every lane in one log

Check 17, `mode`, SHALL run one Cable · XR Build Dev · Dev server comparison in MR, VR and MR again. The entire wearer block SHALL be at most two minutes, with eight-second holds per appearance. The test SHALL only report switch timings and frame times from confirmed, advancing XR frame reports in a worn session. It SHALL name the Wi-Fi, manual Meta Browser, Built, repeated saved-VR and native VR comparisons it does not measure.

#### Scenario: A short worn comparison
- **WHEN** the wearer confirms they see the room and the session draws throughout the holds
- **THEN** the test records fresh frame histograms and both confirmed switches, asks about the two appearances once the room is visible again and tells the wearer to take off the headset

#### Scenario: The cable XR Build Dev Dev server lane starts in saved MR
- **WHEN** the cable, XR Build Dev, Dev server comparison runs
- **THEN** its disposable copy starts once in MR without reading or changing the selected app's saved Mode

#### Scenario: A lane cannot run
- **WHEN** no fresh worn frame sequence is confirmed or the required lane cannot run
- **THEN** the log gives the reason and does not report a measured comparison

#### Scenario: A lane needs a press in the headset
- **WHEN** entry falls back to Meta Browser and needs an Enter press
- **THEN** the dialog names where to press Enter and the run does not benchmark the fallback as XR Build Dev

#### Scenario: Native VR is compared
- **WHEN** a reader compares the short run with a previous native VR reference
- **THEN** the report states that this run supplies no new native VR measurement or reference delta

### Requirement: The headset stereo photos test compares eyes, markers and layers in one log

Debug Tests SHALL offer Headset stereo photos, one step per Cable and Wi-Fi, that starts and ends in MR and takes a photo in VR, MR and VR again in one log. For a VR photo it SHALL log whether the eyes differ, whether the left-only and right-only markers landed in their own halves, how much of each eye is transparent and which layers are absent by design. An MR photo SHALL pass only as one picture from the Quest's own capture, stored as MR without a fallback case.

#### Scenario: Two distinct eyes
- **WHEN** a VR photo holds two real views
- **THEN** the log says each marker was in its own eye and the eyes differ

#### Scenario: MR photo with the room
- **WHEN** the MR photo is one picture from the Quest's own capture
- **THEN** the log names its size and passes it as one picture with the room, and two app-drawn eyes in MR are logged as wrong

#### Scenario: A lane cannot run
- **WHEN** the Quest is not reachable over a link
- **THEN** the log names the lane and why it was skipped, and the test is not recorded as complete

### Requirement: Headset tests replace the waiting text when the app draws

While a headset Debug Test waits for its app, the dialog SHALL name the panel's start stage in a few plain words, such as "Put on the headset". The moment the panel confirms the app's first drawn frame, the dialog SHALL show the launching test's own short text instead, so no waiting text stays up over a drawing app. A text about a setting SHALL show only the setting's name and value. The log's start stage names SHALL stay as they are.

#### Scenario: Render step draws

- **WHEN** a Headset Render variants step's app draws its first frame
- **THEN** the dialog shows that step's setting and value, such as "Anti-aliasing: On", in place of the waiting text

#### Scenario: Render change while the app runs

- **WHEN** the Render step that changes settings while the app runs makes a change
- **THEN** the dialog shows only that setting and its new value, such as "Render scale: 150%"

#### Scenario: Every headset test

- **WHEN** any headset test that waits for its app through the panel's run state sees the first drawn frame
- **THEN** its own text replaces the waiting text before the test reads, asks or records anything else

### Requirement: Recorder and Hands recording tests report each result
The Recorder photo and Hands test and the WebXR Hands recording test SHALL give each photo, take, refusal and Quest lane to the report as a reading saying whether it was stored and opened again, with its size or length and the reason it is missing. Checks that export a hand timeline SHALL report whether it was saved. Both tests SHALL read a take back through one reader of the Recorder's frame table and log its frames, with its length rounded to 0.1 s.

#### Scenario: A photo and take that open again
- **WHEN** the Recorder photo and Hands test stores a photo and a 5.0633 s take whose frame table holds 304 frames
- **THEN** the log says `Hands: stored 5.1 s on desktop; opened again with 304 frames over 5.1 s.` and report.json holds both readings with the photo's bytes and size and the take's length

#### Scenario: A take that does not open again
- **WHEN** the Recorder cannot open a stored take again
- **THEN** its reading says stored but not opened, with the Recorder's reason, and the run fails with `Hands take did not open again.`

#### Scenario: A take that was never stored
- **WHEN** the run ends before the Recorder stored a take
- **THEN** its reading says not stored, with the reason, and the run is incomplete, not failed

#### Scenario: Hands not offered or refused
- **WHEN** the running app offers no Hands recording, or a Hands source refuses with a reason
- **THEN** the reading records that it was skipped or refused and why; a skipped Hands leaves the run incomplete and a refusal does not

#### Scenario: The share of valid joints of a WebXR Hands take
- **WHEN** the WebXR Hands recording test reads back a take of three frames whose hands report 21 and 14 of their 21 joints valid, sent whole or in parts
- **THEN** the log says `3 frames read back, 83% of joints valid` and the take's reading holds 83 as its valid joints

#### Scenario: A readback that never answers
- **WHEN** the Recorder's answer to a take's readback, or to one of its parts, never comes
- **THEN** the take's reading says stored with its opening unknown, and the run is incomplete, not failed

### Requirement: Debug tests list the substeps of each step
Each Debug test SHALL list, for each of its steps, the questions and the instructions to act on that the step gives, in order, built from the tables the test runs. The run SHALL report the substep the step has reached and the list's length, so the Debug dialog can show them. Status lines and the launch's waiting lines are not substeps.

#### Scenario: A step reaches its substeps in order
- **WHEN** a test's step runs its real sequence with stand-in answers
- **THEN** each question and each listed instruction reaches its substep in list order, no question falls outside the list, and a substep is passed over only when the list marks it as one the run may skip

#### Scenario: One row for the whole test
- **WHEN** the Quest connection test runs its chosen steps
- **THEN** the window draws one row of dots for all of them, finished dots green, without groups

#### Scenario: A question asked again
- **WHEN** a step asks the same question again, such as Eye width's comparison after Switch width
- **THEN** the step stays on that question's substep

#### Scenario: A relaunch
- **WHEN** a step relaunches its app
- **THEN** the substeps the relaunch runs again count from where it restarts, and the substeps before it stay reached

### Requirement: Debug Tests fail on their own broken result
A Debug Test SHALL give the run each finding that shows its own result broken, in a few words, so the run fails: a result it made that did not open again, a stereo photo drawn wrong, a setting that did not take effect, an input read while unticked, a Live Pointer change kept after Stop or a dot off its ray's tip, a failed Wake hand-back, a benchmark comparison that stopped, or an answer of no to the test's own question.

#### Scenario: A Quest connection answer of no
- **WHEN** the Quest connection test reads Disconnected with the cable in
- **THEN** the run fails with `Stays Connected while plugged in: no.`

#### Scenario: A stray Live Pointer dot
- **WHEN** the page draws the dot 475 mm from its ray's tip
- **THEN** the run fails with `Dot 475 mm from the ray's tip.`, once however many rows read it

#### Scenario: A live change the layer did not take
- **WHEN** Render scale 150% while running gives the session's layer no new size
- **THEN** the run fails with `Anti-aliasing and Render scale while running: Render scale 150% did not reach the layer.`

#### Scenario: A comparison that stops
- **WHEN** the fresh frames replay of a Tracker tuning test stops
- **THEN** the run fails with `bench:hands fresh stopped with code 1` and the call's last lines as its reason

#### Scenario: The app stopped drawing after the wait
- **WHEN** the wearer answers No to whether the app still draws after the Play on a sleeping headset wait
- **THEN** the run fails with `App stopped drawing after the wait.`

#### Scenario: A photo or result that is only missing
- **WHEN** a photo was not taken, or a mono photo names why
- **THEN** that alone does not fail the run

### Requirement: Debug Tests name readings that are not valid
A Debug Test SHALL give the run each reading it took that is not a valid reading of what it tests, in a few words, so the run reads incomplete: a Not tested verdict, a Sync render or camera view the host did not have as the step names, a page that did not report what the verdict needs, a stereo photo not taken, mono or without a box, a lane skipped, a TensorRT run that fell back to CUDA, unreadable status lines, or MR that fell back to VR.

#### Scenario: A Not tested verdict
- **WHEN** the host did not present at the next refresh with the option on
- **THEN** the run is incomplete with `Option on: not presented at the next refresh.`

#### Scenario: A variant without its Sync render
- **WHEN** the Sync on variant of Hand shake by speed runs with Sync render with tracking off
- **THEN** the run is incomplete with `Sync on: Sync render with tracking Off.`

#### Scenario: MR that fell back to VR
- **WHEN** Hand appearance's MR part draws in VR because the browser has no mixed reality
- **THEN** its reading is skipped, it asks no MR question, and the run is incomplete, as Headset VR and MR reads the same fallback

#### Scenario: A TensorRT run on CUDA
- **WHEN** a TensorRT replay run fell back to CUDA
- **THEN** the run is incomplete with `TensorRT fell back to CUDA.`

#### Scenario: A valid reading that does not hold
- **WHEN** tracking fps drops more than 5% with the camera view on, or the present option gains nothing
- **THEN** that reading is valid and the run reads done

#### Scenario: A hand timeline read without saving
- **WHEN** Scene detail High, Medium and Low or Camera view off and on reads a run's hand timeline
- **THEN** it reports a Hand timeline reading, as a check that saves one does

### Requirement: The headset Render check runs three Foveation lanes

Headset Render: Foveation, `render-foveation`, the Foveation part of check 14, SHALL run three Foveation lanes, each starting at Foveation 0 and changing to 1 while running: Anti-aliasing Auto, Anti-aliasing Off, and Anti-aliasing On with the test-only no-depth marker. It SHALL log the draw path, layer depth and multisample extension the page reports. Check 14, `render`, SHALL keep Anti-aliasing and Render scale, with their own waits.

#### Scenario: The marker lane
- **WHEN** the Anti-aliasing On lane runs
- **THEN** the page carries the no-depth marker for that lane only and the disposable copy is restored afterwards

#### Scenario: Each Render test runs its own variants
- **WHEN** All steps of either Headset Render test runs
- **THEN** it starts only its own variants in the family's order, counts only their steps, and only the Anti-aliasing and Render scale test says what Auto does

### Requirement: The headset Render check traces the Quest's GPU during each Foveation hold

During each Foveation hold the Render check SHALL run Meta's `ovrgpuprofiler -t -v` over the cable, enabling detailed mode with `-e` only if a trace holds no surface and turning it off with `-d` at the end. It SHALL log the eye surface's size, MSAA, bins, ms and stages, and the number of bins with a Fov factor above 1.

#### Scenario: The profiler cannot trace the page
- **WHEN** a trace holds no eye surface
- **THEN** the lane keeps its readback lines, says no GPU trace, and the run reads incomplete, never done

### Requirement: Each Foveation lane ends with whether Foveation reached the drawing

Each lane SHALL end with one line saying whether Foveation reached the drawing (coarser bins at 1, none at 0) and the eye surface ms at 0 and 1. The check SHALL pass on that line, whether or not Foveation reached the drawing; a lane without a trace reads not judged and is a missing reading.

#### Scenario: Foveation reaches the drawing
- **WHEN** the trace at Foveation 1 has bins with a Fov factor above 1 and the trace at 0 has none
- **THEN** the lane's line says Foveation reached the drawing, with the eye ms at 0 and 1

### Requirement: Debug tests open Browser launches in the browser that pressed Start

A Debug test's Browser launches SHALL open in the browser program that sent the test's Start, as Play opens in the browser that pressed Play. The panel SHALL read that program while the Start request is still open and SHALL NOT read it from the test's own requests, which come from XR Build's own process.

#### Scenario: App launch on Browser

- **GIVEN** the panel is open in Chrome
- **WHEN** the person starts App launch on Browser in Debug Tests
- **THEN** Open app opens the app in a Chrome window, and no launch starts XR Build's own process

#### Scenario: Start from a program that is not a browser

- **WHEN** a program that is not a browser starts App launch on Browser
- **THEN** Open app fails with that program's name, saying it is not a browser and nothing was started

#### Scenario: WebXR Hands opens the app in the browser
- **WHEN** the WebXR Hands recording test opens the app for its Browser step
- **THEN** the launch and recording belong to that Browser step in the window and report, not to the App launch Open step

### Requirement: Headset Debug Tests share temporary Output defaults

Debug Tests SHALL start headset apps in Mixed Reality (MR) with Render scale 200% and Anti-aliasing On from one shared default. A Render scale or Anti-aliasing comparison MAY use its own values instead. The defaults SHALL apply only to the disposable test app, never to the selected app's saved settings or to Browser or Desktop runs.

#### Scenario: An ordinary headset test starts its app

- **GIVEN** the selected app has saved Render scale 100%, Anti-aliasing Off and a Foveation choice
- **WHEN** a Debug Test that does not compare Render scale or Anti-aliasing prepares a headset launch or a headset package
- **THEN** it opens in MR, uses Render scale 200% and Anti-aliasing On, keeps the selected Foveation choice and leaves other settings alone; if MR is unsupported it does not fall back to VR

#### Scenario: A Render comparison starts a step by itself

- **WHEN** a Headset Render variants step is selected alone or starts during All steps
- **THEN** it uses its own startup Render values and live changes, including the existing Foveation comparison, without applying the shared headset defaults

#### Scenario: A headset test ends

- **WHEN** a headset test completes, fails or is stopped
- **THEN** the selected app retains Mode and Render choices it had before the test and a later normal launch uses the app's saved choices

#### Scenario: A test runs on Browser or Desktop

- **WHEN** a Debug Test starts an app on Browser or Desktop, including the Browser step of WebXR Hands recording
- **THEN** the headset Output defaults do not change that launch's settings

### Requirement: Headset Debug Tests bound total wearer time

A complete headset Debug Test, including All steps, SHALL require at most five minutes worn in one block. The test SHALL identify when the headset is needed and when to take it off. Off-head work SHALL NOT report idle or stale data as XR frame timings. Only explicit VR observations MAY switch to VR, and the test SHALL return to MR before asking an observation question.

#### Scenario: Preparation and multiple steps
- **WHEN** a headset check prepares or completes another step after its first wearer instruction
- **THEN** preparation before that instruction is off-head, all wearer steps share one deadline, and expiry says to take off the headset without passing unfinished observations

#### Scenario: Embedded Headset package
- **WHEN** All steps runs
- **THEN** its Headset setup, test package and install rows were ready under Prerequisites before Play, and it groups the library and Wi-Fi-off MR observations within two minutes worn, then asks the user to take off the headset for the 3-minute server check
- **AND** a page response confirms only that the server answered then, not that XR ran continuously; no response leaves off-head persistence unconfirmed

### Requirement: Headset Hands and Controllers reads the page while each question is open

The Headset test Hands and Controllers SHALL read the page from the moment each question shows until its answer, and
keep what it showed at any time then: the input counts, each hand's and controller's state, the controller models and
load states, whether a dot was on a control and the dot's distances. It SHALL hold nothing after an answer.

#### Scenario: Answered on the PC
- **WHEN** the wearer answers a question
- **THEN** the next question or Stop follows with no measuring step, and the reading keeps what the page showed while
  the question was open

### Requirement: Headset Hands and Controllers judges each answer by its question's readings

An answer saying a hand, a controller or a dot on a control was seen that its question's readings never showed SHALL be
WRONG and fail the run, as SHALL a ticked input never seen across its step. An answer whose readings miss what it says
SHALL be unconfirmed, never wrong, and leave the run incomplete. The page's controller diagnostic SHALL read the dot of
whichever controller's ray meets a control, so a dot answer is never wrong for the hand the wearer points with.

#### Scenario: Controller put down before the answer
- **WHEN** the right controller is active and its dot on a control while the wearer is asked about the ray and dot, and
  only tracked when they answer On target and Sharp on the PC
- **THEN** both answers read as seen, Controllers only reads as matching the ticks and the run passes

#### Scenario: Controller never active
- **WHEN** Controllers only runs and no controller is active while any of its questions shows
- **THEN** its ticks and each answer saying a controller or dot was seen read as WRONG and the run fails

#### Scenario: Pointing with the other controller
- **WHEN** the wearer holds both controllers and points at a button with the one the page lists second
- **THEN** the controller diagnostic reads that controller's dot on the control, and On target reads as seen

#### Scenario: No reading
- **WHEN** the page reports no input counts while a question is open
- **THEN** that answer reads as unconfirmed and the run is incomplete, not failed

#### Scenario: A report from before
- **WHEN** a report saved before these windows is read
- **THEN** each answer is judged from its one reading, and its readings show no window

### Requirement: Debug Test waits count down from the engine's deadline
Every timed wait of a Debug Test SHALL give the panel its deadline, whether it can end sooner, and what the step does once the time is up, through the one shared wait helper. The test window SHALL count the time left down each second as m:ss from that deadline, keeping its width and not spoken each second. A wait with no known limit SHALL show no count.

#### Scenario: A wait that runs its full time
- **WHEN** a step holds for 20 s
- **THEN** the window shows `0:20 left` and counts down each second, and at zero shows what the step does next instead of `0:00`

#### Scenario: A wait that ends sooner
- **WHEN** a step waits up to 20 s for a reading and the reading comes after 5 s
- **THEN** the window shows `0:20 at most` counting down, and the count goes as the reading comes

#### Scenario: A window opened late
- **WHEN** the test window is closed and opened again, or the page draws late, during a wait
- **THEN** the count shows the time left to the engine's deadline

### Requirement: A Debug Test's step count never passes its total
Each line a Debug Test logs as `Step N of M` SHALL have N at most M in every test and its steps. A relaunch that repeats steps SHALL raise the total rather than pass it.

#### Scenario: A full Headset stereo photos run
- **WHEN** Headset stereo photos runs all its steps
- **THEN** every step line counts against one total and the last reads `Step 13 of 13: results`

### Requirement: Debug Test findings name their step
A Debug Test SHALL give each broken result and each reading that is not valid the step it belongs to, or none when it belongs to no step, so the run saves each step's own outcome.

#### Scenario: Steps that failed in the middle
- **WHEN** App launch finds faults in steps 3 and 4 and none in step 5
- **THEN** the run fails and its saved steps read 3 and 4 failed and 5 done

#### Scenario: A reading no step takes
- **WHEN** a Headset VR and MR run ends with no frame times
- **THEN** the run is incomplete with a reason that starts `Frame times missing` and each step that did its part is done

### Requirement: Failed headset package jobs retain diagnostics

A failed embedded headset package build under Prerequisites SHALL record its final state, error and every job output line in its job's log, with private details redacted, and show its reason on its row. A refused request SHALL record its status and error.

#### Scenario: Package job fails
- **WHEN** the embedded headset package job fails
- **THEN** the job's log retains all of its output lines with private details redacted, and the Test app package row shows the reason with Retry

#### Scenario: Package request is refused
- **WHEN** the package request is refused before a job starts
- **THEN** the job's log retains the redacted refusal status and error

### Requirement: Every Debug Test question is answered Yes or No
Each Debug Test question SHALL be worded so Yes answers it with the expected result, and its buttons SHALL be Yes and No. A third button, Other, with a "What did you see?" field, SHALL exist only where a real outcome fits neither and the panel cannot read it, and the code SHALL state why. Results saved with earlier answers SHALL stay readable.

#### Scenario: A question offers other buttons
- **WHEN** a question offers buttons other than Yes and No, or Other without a stated reason
- **THEN** the answers check fails

#### Scenario: A question contains separate observations
- **WHEN** a Debug Test needs two independent observations from the person
- **THEN** it asks separately for each observation the panel cannot read, and records the answers separately

### Requirement: The test header keeps one bar and shows the run's phase
The Debug Tests header SHALL always hold the Next step button, disabled while idle, so the bar keeps one width and place in every state. It SHALL show Launching, in the amber the Apps page uses, while a test starts or opens its app, Running in green, and Stopping in amber until the stop finished, and the window's corner dot SHALL follow the same phases from the source the Apps page uses, staying amber when the test needs the person.

#### Scenario: The bar does not move
- **WHEN** a test is idle, launching, running and stopping
- **THEN** the bar's width and place are the same in each state

### Requirement: Results can be deleted all at once
The Results tab's menu SHALL end with a danger item, Delete all results, disabled while the list is empty or a test runs. It SHALL ask in the confirmation modal how many results of which test go, then delete exactly the results the tab lists, with their reports and logs, only inside the results folder and never through a link. A result whose files cannot be deleted SHALL stay listed and be named.

#### Scenario: Another test's results stay
- **WHEN** all results of one test are deleted
- **THEN** the results of other tests remain

### Requirement: A result's Output is every text log as one text
A result's Output SHALL hold every text file of the run as one text, each under a heading line with its file name, the readable log first and report.json last, redacted as a shared copy is. The row's copy button while it is folded and the log block's while it is open, only one shown at a time, SHALL put that whole text on the clipboard as plain text. The panel SHALL make no ZIP.

#### Scenario: A failed run is pasted into a chat
- **WHEN** the person copies Output of a failed run
- **THEN** the clipboard holds the log, then the report, as text, and the folder line names where the rest is

#### Scenario: A file that is not text
- **WHEN** a run's folder holds a photo, a raw timeline export or a text file over 1 MB
- **THEN** Output lists its name and size, says to attach it from the folder, and the last line shows the run's folder name with an icon that opens the folder

### Requirement: Debug Tests take at most five minutes from Play

Each Debug Test's All steps SHALL take at most five minutes from Play to its result with its Prerequisites ready, and its declared waits SHALL add up to at most five minutes. A test still over the limit SHALL be listed with the split that brings it under, and SHALL leave the list once it fits. A split test SHALL run only its own steps of the test it came from, with that test's runner and Prerequisites.

#### Scenario: A longer wait
- **WHEN** a test's declared waits add up to more than five minutes and it is not listed with its split
- **THEN** the pc-checks tests fail and name the test and its waits

#### Scenario: A listed test fits
- **WHEN** a test listed as over the limit expects five minutes or less
- **THEN** the pc-checks tests fail and say to take it off the list

#### Scenario: A test is split
- **WHEN** a test over the limit is split
- **THEN** its tests together run each of its steps once in its order, its first test keeps its id, number and saved results, the others take new numbers and are listed beside it, and All steps of each runs only that test's steps

### Requirement: The embedded package check shows why its server stopped

The Embedded Headset package check SHALL open the test app Prerequisites installed, after checking its version, and keep it. During the off-head wait it SHALL read the page every 30 seconds and log the first miss with its time. It SHALL log the Wi-Fi state before the reopen and restore it. When the page does not answer, it SHALL save the Quest's adb forwards, the app's services, the listening ports, its logs since the wait began, and whether the app's browser task was still open.

#### Scenario: The server stops during the wait
- **WHEN** the page stops answering 90 seconds into the wait
- **THEN** the log names the first miss at 90 seconds, and the result saves the evidence and whether the browser task was still open

#### Scenario: The embedded server stops
- **WHEN** the embedded server's stop closes its socket
- **THEN** the Quest's log names who stopped it

### Requirement: Every Debug test reports one row for the whole test
Each Debug test SHALL report the substeps of all the steps it runs as one row: the row's length, the substep reached, and the range the current step covers. This row replaces the per-step count the run reported before.

#### Scenario: A test with several steps
- **WHEN** a test runs two steps of three and four substeps
- **THEN** the run reports seven substeps, and the current step's range inside them, and the row stays in the saved run after it ends

### Requirement: The live Pointer and Input tests judge each answer from its question's readings

Live Pointer and Realistic models and Live Input SHALL judge each answer using only the readings taken while its question was open. A contradiction SHALL fail the affected step and run. An answer that lacks the evidence needed to judge it SHALL leave the affected step and run incomplete unless another finding fails the run.

#### Scenario: An answer agrees with its window
- **WHEN** a controller and its dot are seen while asked about them but the wearer puts the controller down before answering on the PC
- **THEN** the answer is confirmed by that question's readings and not contradicted by the controller's later state

#### Scenario: Readings contradict an answer
- **WHEN** a Yes or No answer claims an outcome its question's readings contradict
- **THEN** the report marks that answer WRONG and the affected step and run fail

#### Scenario: Evidence is missing
- **WHEN** the page does not provide the reading needed for an answer, even if a different question recorded it
- **THEN** that answer is unconfirmed and the affected step and run are incomplete, not failed on that answer

#### Scenario: The wearer is asked a question
- **WHEN** Live Pointer, Realistic models or Live Input shows a question
- **THEN** it asks briefly with Yes for the expected outcome and No for its opposite, offering Other only if a real outcome fits neither and the page cannot read it

#### Scenario: All steps start with prerequisites ready
- **WHEN** either test runs All steps
- **THEN** its full run fits within five minutes from Play through the result, without a measuring hold after an answer

### Requirement: Tracker tuning sweeps run unattended

One start in Debug Tests SHALL run a Tracker tuning batch for the selected engine, replaying the same kept Camera recording as a series of cases under five minutes each. Each case SHALL run selected variants at one rate without a camera operator. The batch SHALL be stoppable between cases and save one result per engine, with comparisons against the matching reference and baseline and any incomplete comparisons named.

#### Scenario: An unattended sweep has a kept recording
- **WHEN** a person starts a Tracker tuning batch with a kept Camera recording
- **THEN** it uses that recording for every variant at both rates without waiting for any operator input
- **AND** no sweep case is offered as a test over the time limit

#### Scenario: A person stops before the next case
- **WHEN** a person stops the batch between cases
- **THEN** the next case does not start and one saved result identifies which cases did not finish

#### Scenario: A replay fails or exceeds its case budget
- **WHEN** a case cannot finish within its time budget or returns unusable results
- **THEN** the report marks the missing case and does not issue a complete verdict for the affected comparison

### Requirement: Turn wait measures whether a shorter replay stays comparable

One Play in Debug Tests SHALL compare the 40- and 60-second Turn wait windows using the same kept Camera recording and the same case runner as the Tracker tuning sweep. It SHALL run both sides of each duration on both engines as separate cases under five minutes each and save one result with timings and verdicts only. The ordinary tests SHALL retain 60-second measurements unless the saved comparison passes.

#### Scenario: Both measurement windows give comparable results
- **WHEN** both engines give comparable tracking and page rates, with the same verdict at each duration
- **THEN** the saved comparison shows that the shorter measurement is comparable on both engines

#### Scenario: A deliberate short deadline
- **WHEN** validation runs the timeout probe with a limit shorter than its measurement
- **THEN** the saved result shows that the probe ended without a verdict and that a normal case finished inside its 270-second budget

#### Scenario: A measurement case times out or is incomplete
- **WHEN** any case runs out of time or cannot be measured reliably
- **THEN** the comparison does not pass and names the missing result without offering a verdict for the affected comparison

### Requirement: Recorder video comparison

Debug Tests SHALL offer a separate Recorder video test. One Play SHALL compare the offered formats in 2D and 3D, and check resize and app-end settlement. It SHALL read saved clips back and leave unobserved evidence Incomplete and observed broken output Failed.

#### Scenario: An unidentified Video Start
- **WHEN** Start does not return the clip identity
- **THEN** the check closes its own app and ends the comparison without sending a Video Stop or crediting another clip

#### Scenario: Eye identity on Station
- **WHEN** the Recorder video test compares a stereo clip from its prepared Station app copy
- **THEN** the log credits the known left-eye marker, fails a known right-eye marker, or leaves unclear or unread evidence Incomplete, independently of size, codec, cadence and seek
- **AND** ordinary runs and packages do not draw the test marker

### Requirement: Play to saved Results deadline

All Debug Tests SHALL share one monotonic five-minute limit from Play through admission, app launch, execution, owned cleanup, and saving Results. Preparing Prerequisites SHALL remain outside that limit.

#### Scenario: The run reaches its deadline
- **WHEN** a Debug Test lacks time for more work after Play
- **THEN** it stops admitting work, uses the reserved time for cleanup and Results, and does not report missing evidence as a pass

### Requirement: Voice Assistant on Quest 2 is one short headset test

Debug Tests SHALL offer a headset test, Voice Assistant on Quest 2, that takes at most five minutes from Play. Its Prerequisites SHALL list the test copy of the app, Voice Assistant's model files and, last, the connected Quest, and nothing SHALL be built or installed after Play. It SHALL have an automatic step that runs with nobody wearing the headset and a spoken step.

#### Scenario: The model files are missing
- **WHEN** some of Voice Assistant's model files are not on the PC
- **THEN** the Prerequisites row says how many are missing and that App > Models downloads them, and Play stays unavailable

#### Scenario: The wearer does not start the spoken step
- **WHEN** the wearer answers that they are not ready
- **THEN** the log says the spoken step did not start and keeps every automatic number

### Requirement: The test reports its numbers and never blocks

The automatic step SHALL record the Gift Workshop's load times, memory, model device, frame times and reply times, and the spoken step SHALL record what the wearer said and what ran. The test SHALL report them and SHALL NOT fail for a number over its budget.

#### Scenario: Every number of the automatic step
- **WHEN** the automatic step ends
- **THEN** the log holds the load time of the speech models and of FunctionGemma, page memory after load, the device the model ran on, frame time median and 95th percentile idle, while listening and while the model reads a sentence, the time from the end of a recorded clip to its result in English, Russian, Ukrainian, Polish and German, and the Quest's free memory before, after load and after the app closes

#### Scenario: The headset draws no frames
- **WHEN** nobody wears the Quest and the app draws no frames
- **THEN** the log says within a few seconds that no frames were drawn, the frame times are left out, and the load, memory and reply readings still come

#### Scenario: The page never loads
- **WHEN** nobody wears the Quest and the page has not loaded 60 seconds after the launch
- **THEN** the run ends at once and says the page did not load

#### Scenario: A number over its budget
- **WHEN** a frame time is above 13.9 ms
- **THEN** its log line says it is over the 72 Hz budget and the run is not failed, and reply times carry no budget

#### Scenario: Messages while it runs
- **WHEN** a reading arrives while the test runs
- **THEN** the message is its name and its value, such as "Frame time idle median: 11.2 ms"

#### Scenario: No test asked
- **WHEN** Voice Assistant runs in any other way
- **THEN** it reports no reading and shows no measurement prompt

### Requirement: Recorder video clip size

The Recorder video test SHALL compare each clip's coded size with the page the native host presents, as the host's log
names it: the whole page in 2D and its left half, one eye, in 3D. The size the app draws at SHALL NOT be the expected
size, and the page rate line SHALL give both. The log SHALL count its steps against their real total.

#### Scenario: A scaled stereo display
- **WHEN** the app draws each eye at 720x810 on a display whose host page is 1920x1080 in 2D and 3840x1080 in 3D
- **THEN** a 2D clip coded 1920x1080 and a 3D clip coded 1920x1080 pass the size check, and the page rate line gives the picture 1920x1080 and the size drawn

#### Scenario: A clip with both eyes
- **WHEN** a 3D clip is coded 3840x1080 on that display
- **THEN** its size check fails, naming the display's 1920x1080

#### Scenario: Step total
- **WHEN** the Recorder video test runs all its steps
- **THEN** each step line reads its number of the run's whole step count
