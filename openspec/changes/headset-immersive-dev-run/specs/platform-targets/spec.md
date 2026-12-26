## MODIFIED Requirements

### Requirement: Headset Run starts the app on a connected Quest

With Headset selected, Run SHALL open the local app in an immersive runtime on one authorized headset over USB or ADB over Wi-Fi, without Publish or Build. The app SHALL reach the PC through `adb reverse` and use the admitted Headset Run values and controller bindings. Stop SHALL close the owned launch and remove its routes.

#### Scenario: Run by cable
- **WHEN** a headset is on the cable, its immersive runtime is ready, and the person presses Run with Dev server off
- **THEN** the app's last build opens in XR with no browser window, permission or Enter click, package build, or publication

#### Scenario: Run with the dev server
- **WHEN** the person presses Run with Dev server on and an authorized headset with its immersive runtime ready
- **THEN** the app opens in XR from source without a browser window or permission or Enter click

#### Scenario: Android starts the activity but the app does not draw
- **WHEN** the Android activity starts but the admitted app does not complete an immersive draw before the deadline
- **THEN** Run does not report running, reports the startup failure, and releases the activity and routes without opening a flat window

#### Scenario: Stale status report
- **WHEN** a page from a cancelled or replaced launch reports an immersive frame
- **THEN** the report cannot make the current launch running or revive the cancelled launch

#### Scenario: Stop
- **WHEN** the person presses Stop
- **THEN** the owned headset launch closes, its reversed ports are removed and its dev server stops

## ADDED Requirements

### Requirement: Headset Run prepares a local immersive runtime explicitly

Headset Run SHALL offer one-time setup for a missing supported runtime on an authorized headset. Setup SHALL verify the pinned release before install and honour the runtime's onboarding. Run SHALL NOT install dependencies implicitly, modify browser permission state or replace an unrelated installed package.

#### Scenario: Runtime missing on an authorized headset
- **WHEN** the panel can use the headset but its immersive development runtime is missing
- **THEN** the Run tab preserves the headset's status and offers the existing prerequisite install pattern before pressing Run can start an app

#### Scenario: Install fails verification
- **WHEN** the prerequisite download does not match the pinned release
- **THEN** setup reports the verification failure and installs nothing on the headset

#### Scenario: Runtime ready
- **WHEN** an authorized headset already has the supported runtime and its onboarding is complete
- **THEN** pressing Run reuses that runtime without setup, an app package build or a prompt from the development workflow

### Requirement: Headset Dev server reloads return to immersive rendering

A supported in-place development update SHALL leave the current immersive session running. A full reload SHALL re-enter immersive mode and only report readiness for the current reload after a new immersive draw. Pending reopen work SHALL NOT restart a stopped run.

#### Scenario: In-place update
- **WHEN** the dev server updates the app in place
- **THEN** the app displays the update in its current session without launching the runtime again

#### Scenario: Full reload
- **WHEN** a dev server change requires a full page reload
- **THEN** the immersive runtime opens the updated document without a browser window or a headset click and records a fresh immersive draw

#### Scenario: Stop during reload
- **WHEN** the person presses Stop while a reload is pending
- **THEN** the pending reload cannot reopen the app and its routes are removed
