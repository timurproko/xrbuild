## ADDED Requirements

### Requirement: Headset Input changes while the app runs

While a Headset app runs, Input SHALL stay editable and a change SHALL apply to that run only, without saving it or starting a new session. Every Headset Run SHALL request hand tracking as an optional session feature, stamp the WebXR hand policy and attach controllers, whatever Input was saved. Build and Publish SHALL request only what the saved Input asks.

#### Scenario: Hands turned on while the app runs
- **WHEN** Hands is off in the saved Input and the person ticks Hands while a Headset app runs
- **THEN** tracked hands drive the app within about a second, the Pointer tab shows Hand ray, and after Stop Input shows the saved values again

#### Scenario: Controllers turned off while the app runs
- **WHEN** the person unticks Controllers while a Headset app runs
- **THEN** controllers stop pointing and their models and rays disappear, with the session unchanged

#### Scenario: Build keeps the saved Input
- **WHEN** Hands is off in the saved Input and the app is built or published
- **THEN** the page does not ask for hand tracking
