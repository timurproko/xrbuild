# Spec Delta

## MODIFIED Requirements

### Requirement: Run presets and parameter layout stay consistent

General SHALL show applicable declared runtime fields on Run, Publish and Build. The Run card SHALL contain only Platform and Dev server settings. General SHALL use standard half-row dropdowns. Desktop and Browser SHALL place Fullscreen and Camera Projection in separate grid cells below them and retain forced-state explanations. Other declarations SHALL keep their following left-packed switch line.

#### Scenario: Conditional headset fields
- **WHEN** Headset Input changes among None, Hands, Controllers and both
- **THEN** Input keeps the same half-row width, Controller models appears only for Controllers with Off first, and Hand ray appears only for Hands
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
