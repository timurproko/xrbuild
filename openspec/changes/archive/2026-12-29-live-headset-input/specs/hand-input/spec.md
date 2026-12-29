## ADDED Requirements

### Requirement: Headset Run takes WebXR hands whatever Input was saved

A Headset Run SHALL always use the WebXR hand policy and prepare the saved Hands preset's correction, because Input can turn Hands on while it plays; while Hands is off the page SHALL read no joints. Build and Publish SHALL keep the saved Input, so a page built with Hands off asks for no hands.

#### Scenario: Hands off at start, on later
- **WHEN** a Headset Run starts with Hands off and the person turns Hands on
- **THEN** WebXR hands enter the shared pipeline with the saved preset's correction
