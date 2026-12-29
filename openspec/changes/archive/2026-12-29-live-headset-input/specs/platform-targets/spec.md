## ADDED Requirements

### Requirement: Headset Input changes while the app runs

While a Headset app runs, Input SHALL stay editable and a change SHALL apply to that run only, without saving it or starting a new session. Every Headset Run SHALL request hand tracking as an optional session feature, stamp the WebXR hand policy, admit the saved Hands preset and stage the controller model files, whatever Input was saved. Build and Publish SHALL request only what the saved Input asks. The same app run on Desktop or Browser SHALL keep Input locked.

#### Scenario: Hands turned on while the app runs
- **WHEN** the saved Input is Controllers only and the person ticks Hands while a Headset app runs
- **THEN** tracked hands drive the app within about a second, the Pointer tab shows Hand ray, the saved Hands preset's correction applies, and after Stop Input shows the saved values again

#### Scenario: Controllers turned off and on while the app runs
- **WHEN** the saved Input is Controllers only, a controller's ray and Realistic model are visible, and the person unticks then ticks Controllers while the app runs
- **THEN** its ray and model disappear and then return with Realistic models available, and a press made while it was off does nothing

#### Scenario: Build keeps the saved Input
- **WHEN** Hands is off in the saved Input and the app is built or published
- **THEN** the page does not ask for hand tracking and reads no hands

#### Scenario: Another run keeps Input locked
- **WHEN** the app runs on Desktop or Browser
- **THEN** Input stays locked while it runs
