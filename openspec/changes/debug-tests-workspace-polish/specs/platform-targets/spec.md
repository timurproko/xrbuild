## MODIFIED Requirements

### Requirement: Headset hand ray setting

The Pointer tab SHALL show Hand ray on Headset, as the switch in the Ray pointer heading, only when Hands is selected. Hand ray SHALL default Off and SHALL NOT point at runtime without Hands enabled. Applicable Headset publication SHALL carry the admitted value. Host targets SHALL NOT stamp it.

#### Scenario: Default headset build
- **WHEN** no Hand ray is explicitly selected and Hands is on
- **THEN** the Pointer tab shows the Ray pointer switch Off and an applicable publication declares it off

#### Scenario: Hand ray turned on
- **WHEN** a person turns the Ray pointer switch on in the Pointer tab
- **THEN** working settings store the Hand ray choice and the next applicable publication declares it on

#### Scenario: Hands off
- **WHEN** the person turns Hands off after enabling Hand ray
- **THEN** the Ray pointer switch disappears and the applicable runtime does not point with hands

#### Scenario: Invalid value
- **WHEN** the app's `headset.handRay` or an admitted Hand ray setting is not a boolean
- **THEN** the affected validation rejects it instead of delivering an invalid value

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no Hand ray declaration
