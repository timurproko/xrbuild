## MODIFIED Requirements

### Requirement: Honest staged recording controls

Record SHALL sit immediately after Pause, red only for a running target with at least one enabled Mouse or Hands kind and compatible sources for every enabled non-deferred kind, otherwise grey. Keyboard/text SHALL remain deferred and excluded. During capture it SHALL be pressed and the status SHALL show only a red counter (00:46); finalization SHALL show red Saving. Tooltip SHALL remain Record. Eligibility SHALL NOT start a provider or rely on running flags alone.

#### Scenario: Existing live target without capture support
- **WHEN** a managed app or Hands session runs but no compatible recording backend is available
- **THEN** Record remains unavailable with bounded internal guidance and no recording or synthetic source starts

#### Scenario: Unsupported enabled app input
- **WHEN** an app has fresh hands but also enables a non-deferred input kind without compatible capture support
- **THEN** Record is unavailable rather than recording only the hand subset

#### Scenario: Deferred keyboard alongside Mouse
- **WHEN** a capture-ready Mouse app also enables keyboard and delivers physical keys, text or composition records
- **THEN** only enabled Mouse and Hands tracks are captured, keyboard/text is dropped before persistence and a keyboard-only app remains unavailable

#### Scenario: Counting a take
- **WHEN** a Hands take records
- **THEN** the run status shows only the elapsed time in the recording red as 00:00 in equal-width digits, or 1:00:00 from an hour on, screen readers and the status tooltip read Recording with that time, and no header button moves

#### Scenario: Saving a take or a photo
- **WHEN** a take stops and is being saved, or a photo is being saved
- **THEN** the run status shows Saving in the same red, and the run's own status returns once it is saved

#### Scenario: The time stops with the take
- **WHEN** a take ends or its target's Pause is acknowledged
- **THEN** the counter stops at the take's last reading instead of counting on

## ADDED Requirements

### Requirement: A saved take frees the capture button

The Recorder keeps its last take after saving it; a take SHALL count as running only while it is arming, recording or saving. Once a take is saved, whichever way it ended, the capture button SHALL be ready and the next photo or take SHALL start without restarting XR Build. Each ended take SHALL add one line to Logs with its id, why it ended, its length and its partial reason.

#### Scenario: Stopped with the button
- **WHEN** a person presses the pressed capture button during a Hands take
- **THEN** the take is saved, the button returns to Record hands, and Logs reads that the take ended by user with its length

#### Scenario: Ended without the person
- **WHEN** a take ends because the headset sleeps, the time limit passes or the app stops
- **THEN** the button is no longer pressed, the next take or photo starts, and Logs names source-stale, maximum or target-stopped as the reason

#### Scenario: Cleaning up after Debug Tests
- **WHEN** Debug Tests ends its captures while the Recorder holds an already saved take
- **THEN** no stop request is sent for that take
