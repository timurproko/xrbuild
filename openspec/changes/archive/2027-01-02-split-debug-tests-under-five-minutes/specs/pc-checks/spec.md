## MODIFIED Requirements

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

### Requirement: The live Pointer and Input test changes settings while the headset app runs

The Headset tests Live Pointer and Realistic models and Live Input SHALL run each step on a disposable Dev server copy over the cable. They SHALL change Pointer and Input only through the run's temporary settings, ask the wearer after each change and read the page's input counts and controller diagnostic from each question until its answer, keeping what the page showed in that window. One report per test SHALL hold every answer and reading.

#### Scenario: Realistic models from three heights
- **WHEN** the Realistic models step runs with Controllers only and Realistic models
- **THEN** it asks whether the models are in the hands and their trigger and buttons move, and whether the dot is round and on top from waist, chest and eye height, recording model load state, dot hit and dot-to-aim while each question is open

#### Scenario: Pointer changes without Stop
- **WHEN** the Live Pointer step runs
- **THEN** it turns the Controller switch off and on, sets Ray pointer's Mode to Controllers, Hands, both and None, changes the ray Colour, sets Dot's Mode to Controllers, Hands and None, and changes the dot Style, Scale and Colour while the app runs, asking after each whether it changed within about a second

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

### Requirement: The headset Render check runs three Foveation lanes

Headset Render: Foveation, `render-foveation`, the Foveation part of check 14, SHALL run three Foveation lanes, each starting at Foveation 0 and changing to 1 while running: Anti-aliasing Auto, Anti-aliasing Off, and Anti-aliasing On with the test-only no-depth marker. It SHALL log the draw path, layer depth and multisample extension the page reports. Check 14, `render`, SHALL keep Anti-aliasing and Render scale, with their own waits.

#### Scenario: The marker lane
- **WHEN** the Anti-aliasing On lane runs
- **THEN** the page carries the no-depth marker for that lane only and the disposable copy is restored afterwards

#### Scenario: Each Render test runs its own variants
- **WHEN** All steps of either Headset Render test runs
- **THEN** it starts only its own variants in the family's order, counts only their steps, and only the Anti-aliasing and Render scale test says what Auto does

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

### Requirement: The turn check compares the tracker's turn wait off and on from one recording

Turn wait SHALL be one test per engine, TensorRT and CUDA. Each SHALL replay the newest recording a Camera recording result keeps, which Prerequisites lists before Play, with the workspace's `pnpm bench:hands turn` on its engine, the tracker's turn wait off, then on, and Sync render with tracking on at Render 45, Tracking 60 and Rate step 10. It SHALL write into one log the comparison table, each run's rates and turn wait totals, and whether the wait helps on that engine.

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

### Requirement: The tune check compares every tracker setting from one recording

Tracker tuning SHALL be a test per engine for fresh frames and a test per engine for the sweep's second-hand search, depth sample and smoothing variants. Each SHALL replay the newest recording a Camera recording result keeps with the workspace's `pnpm bench:hands` `fresh` or `sweep --latency-variants` on its engine. Its log SHALL end with a keep or change line per setting it compared, with the numbers behind it, and on TensorRT whether the hand models ran on it.

#### Scenario: Every comparison from one recording
- **WHEN** the person runs a Tracker tuning test in Debug Tests with a Camera recording kept
- **THEN** the test records nothing, runs its one `bench:hands` call on the newest kept recording unattended, and the last lines of the log are the verdict line of each setting it compared and, on TensorRT, the TensorRT line

#### Scenario: Command the workspace does not have
- **WHEN** the workspace's `bench:hands` has no `fresh` command, or its `sweep` has no `--latency-variants` option
- **THEN** Prerequisites lists bench:hands with Update for the test that uses it, and a test started without it stops before it closes any app, its log saying in plain words what to do

#### Scenario: One comparison stops
- **WHEN** the test's `bench:hands` call exits with an error
- **THEN** the test stops and its log names the call and its last lines

#### Scenario: No replay command at all
- **WHEN** the workspace's `bench:hands` has none of `turn`, `fresh` and `sweep`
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
