## ADDED Requirements

### Requirement: Headset hand ray setting

An app SHALL carry a headset Hand ray setting, off unless set to `true`, shown as a checkbox in the headset Build tab
and disabled while Hands is off. Headset packages and publications SHALL stamp it with the declared hands and
controllers inputs; it SHALL be on in the runtime only with hands on. Host targets SHALL NOT read or stamp it.

#### Scenario: Default headset build
- **WHEN** a headset app with no Hand ray setting is built
- **THEN** the Build tab shows Hand ray unchecked and the page declares the hand ray off

#### Scenario: Hand ray turned on
- **WHEN** the author checks Hand ray for a headset app
- **THEN** the app's headset setting stores `handRay: true` and the next headset build declares the hand ray on

#### Scenario: Hands off
- **WHEN** a headset app stores `handRay: true` and turns Hands off
- **THEN** the Hand ray checkbox is disabled and the runtime does not point with hands

#### Scenario: Invalid value
- **WHEN** an app's `headset.handRay` is not a boolean
- **THEN** manifest validation reports `headset.handRay` and the app is not built

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no hand ray declaration
