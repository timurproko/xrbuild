## MODIFIED Requirements

### Requirement: Headset hand ray setting

The Pointer tab SHALL offer Hands in Ray pointer's Mode on Headset only when Hands is selected, stored as `headset.handRay`. Hand ray SHALL default Off and SHALL NOT point at runtime without Hands enabled. Applicable Headset publication SHALL carry the admitted value. Host targets SHALL NOT stamp it.

#### Scenario: Default headset build
- **WHEN** no Hand ray is explicitly selected and Hands is on
- **THEN** Ray pointer's Mode does not include Hands and an applicable publication declares the hand ray off

#### Scenario: Hand ray turned on
- **WHEN** a person adds Hands to Ray pointer's Mode in the Pointer tab
- **THEN** working settings store the Hand ray choice and the next applicable publication declares it on

#### Scenario: Hands off
- **WHEN** the person turns Hands off after enabling Hand ray
- **THEN** Ray pointer's Mode no longer offers Hands and the applicable runtime does not point with hands

#### Scenario: Invalid value
- **WHEN** the app's `headset.handRay` or an admitted Hand ray setting is not a boolean
- **THEN** the affected validation rejects it instead of delivering an invalid value

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no Hand ray declaration

### Requirement: Run presets and parameter layout stay consistent

General SHALL show applicable declared runtime fields on Run, Publish and Build. The Run card SHALL contain only Platform and Dev server settings. General SHALL use standard half-row dropdowns. Desktop and Browser SHALL place Fullscreen and Camera Projection in separate grid cells below them and retain forced-state explanations. Other declarations SHALL keep their following left-packed switch line.

#### Scenario: Conditional headset fields
- **WHEN** Headset Input changes among None, Hands, Controllers and both
- **THEN** Input keeps the same half-row width and stays alone in Display, while the Pointer tab shows the Controller switch only for Controllers and each Mode offers only the inputs Input has
- **AND** hidden rows have no placeholder and a completed save does not leave Input busy

#### Scenario: Development option and preset comparison
- **WHEN** the person changes only Dev server
- **THEN** it stays on the Run card and absent from the preset payload and match calculation

#### Scenario: Desktop and Browser general fields
- **WHEN** Desktop or Browser is selected
- **THEN** in the two-column General grid Fullscreen sits under Display or monitor in the first column and Camera Projection under Input in the second; inapplicable fields are absent rather than shown as not applicable
- **AND** the current mode follows the switch immediately: Perspective when on (non-flat), Orthographic when off, without changing the saved value merely by drawing the switch

#### Scenario: Other declarations retain grouped switches
- **WHEN** a Headset or other plugin declaration shows switches after its dropdowns
- **THEN** they start together on a left-packed line below the dropdowns even if the second dropdown is absent
