## ADDED Requirements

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
- **THEN** it keeps the Headset Setup prerequisite and groups the library and Wi-Fi-off MR observations within two minutes worn, then asks the user to take off the headset for the ten-minute server check
- **AND** a page response confirms only that the server answered then, not that XR ran continuously; no response leaves off-head persistence unconfirmed

## MODIFIED Requirements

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

Debug Tests SHALL offer a Quest connection check whose Cable, Wi-Fi and Recovery steps run in any order into one log. Each step SHALL read the Run badge's status, the adb device list and the Quest's power every 3 s, with serials and addresses replaced by labels. The check SHALL only read adb and Windows: it SHALL NOT restart the adb server, reconnect a device beyond the badge's own refresh, or change a Windows device.

#### Scenario: Cable through idle, sleep, wake, Play and unplug
- **WHEN** the Cable step runs on a plugged-in Quest that remains off the head through idle, sleep, wake and Play, unplugged and plugged back in
- **THEN** the log tags every read with its leg, and the results say whether the badge left Connected while plugged in, read Asleep when power independently reported awake, and whether Play over the cable was refused only after the unplug

#### Scenario: The app draws after the unworn Cable hold
- **WHEN** Cable Play reaches the Quest and it remains off-head for ten seconds
- **THEN** the wearer puts it on once, and the log says whether the app drew and whether Enter was needed, without claiming continuous off-head frames

#### Scenario: Wi-Fi Play on a sleeping Quest
- **WHEN** the Wi-Fi step presses Play over Wi-Fi on an unplugged Quest whose screen is dark
- **THEN** the log records whether Play waited for the Quest, woke it and opened the app, and asks for the one wearer observation after a fresh draw when the Cable step did not already use it

#### Scenario: A Cable miss after Wi-Fi with the cable in
- **WHEN** Cable reads Disconnected after a Wi-Fi Play in the Recovery step while the cable stays in
- **THEN** the log places the miss as the panel's, USB debugging, the adb and driver path, below adb or unknown from that moment's adb list and Windows device list before the Disconnected press, then records whether the press brought Cable back, whether Play then reaches the Quest and what Wi-Fi reads

#### Scenario: The miss does not recur
- **WHEN** Cable reads Connected after the Recovery step's Wi-Fi Play
- **THEN** the results say the miss did not recur and its cause and recovery are unverified, and say when that Play found ADB over Wi-Fi already on so the leg that can cause the miss did not run

#### Scenario: A timed wait names what it observes
- **WHEN** a Cable, Wi-Fi or Recovery step waits for a set time or for a reading after an answer
- **THEN** the test dialog shows the observation in progress and its length in a few words, such as `Cable: asleep, 20 s` or `Cable: unplugged, up to 20 s`, instead of `Getting the next step ready`, and the waits keep their lengths and verdicts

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
