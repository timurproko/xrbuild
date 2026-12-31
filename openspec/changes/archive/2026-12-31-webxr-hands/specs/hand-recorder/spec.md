## ADDED Requirements

### Requirement: WebXR Hands on Browser and Headset runs

The Recorder SHALL offer Hands for a running Browser or Headset app only while its own page reports an active WebXR session with Hands enabled and a current, verified joint stream with a clock known within 50 ms. It SHALL refuse otherwise with the reason and SHALL NOT acquire a device. Offering Hands SHALL NOT depend on whether the run also takes Mouse, and a take of only Hands SHALL record only Hands.

#### Scenario: Eligible run
- **WHEN** a Headset run reports fresh joints from an active session
- **THEN** Hands can be armed and the take is stamped Headset

#### Scenario: Refused run
- **WHEN** Hands is off for the run, the session has ended, the page has gone quiet or no joint has been verified
- **THEN** the Recorder names that reason and starts no take

### Requirement: Honest WebXR hand takes

A WebXR hand take SHALL be a `webxr-hands` track in the page's clock that keeps each joint's validity, the reference frame epoch and every gap, and SHALL NOT carry confidence, gestures or a native raw label. A gap, a run that ends, Hands turned off or a silent page SHALL end the take as partial.

#### Scenario: Missing joint
- **WHEN** a joint has no pose in a frame
- **THEN** the take stores it as invalid without a position

#### Scenario: Run ends during a take
- **WHEN** the run stops while recording
- **THEN** what arrived is saved as a partial take with the reason

### Requirement: WebXR hand takes play in the viewer only

A WebXR hand take SHALL play its skeleton in the Recordings viewer. Replay into a running app SHALL be unavailable for it, showing why, until a target proves it accepts such input.

#### Scenario: Open a Headset take
- **WHEN** the person opens a Headset Hands take
- **THEN** the skeleton plays locally and Replay in running app is disabled with its reason
