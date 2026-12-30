## MODIFIED Requirements

### Requirement: Each controller is a Settings section

The Controllers section SHALL show Left and Right as secondary tabs when both sides apply, with one side's drawing and callouts at a time, and the browser SHALL keep the chosen side. One applicable side SHALL show alone with its heading and no tabs. The sides SHALL have no preset menu of their own: the Settings header's Run presets menu covers them. Controllers SHALL be one settings section titled Controller, a tab when its card is collapsed, with no other such tab or dark heading band.

#### Scenario: Expanded controller sections
- **WHEN** Runtime is expanded on a Headset app with Controllers selected
- **THEN** the section's heading reads Controller, and it shows Left and Right tabs with Left chosen, and only the left drawing and its callouts, without repeating a title in a dark band
- **AND** choosing Right by a click or an arrow key shows only the right drawing and its callouts

#### Scenario: Compact controller tabs
- **WHEN** Runtime is compact on a Headset app with Controllers selected
- **THEN** the section's tab reads Controller, and the Left and Right tabs stay, with the side chosen before
- **AND** the Settings header shows one Run presets menu and no other preset menu

#### Scenario: Chosen side after a reload
- **WHEN** the person chose Right and the page loads again
- **THEN** Right is still chosen and its drawing shows

#### Scenario: One applicable side
- **WHEN** the Run platform declares only one controller side
- **THEN** that side's drawing shows with its heading and no Left or Right tabs

#### Scenario: Running app locks binding changes
- **WHEN** the selected app is running and exposes controller mappings
- **THEN** every binding menu is disabled

#### Scenario: Host app has no controller sections
- **WHEN** controller mapping settings do not apply to the current Run platform or input
- **THEN** the controller sections are absent, while Application remains present
