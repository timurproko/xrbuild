## MODIFIED Requirements

### Requirement: Each controller is a Settings section

The Application card SHALL group the applicable Left and Right drawings, headings and callouts inside its controller subgroup, sharing one schema choice. Controllers SHALL be one section of Application, which becomes one of its tabs when Application is collapsed. There SHALL NOT be separate Left or Right tabs, a Controllers tab in Runtime or extra dark heading bands.

#### Scenario: Expanded controller sections
- **WHEN** Runtime is expanded on a Headset app with Controllers selected
- **THEN** Application shows applicable controller sections with one drawing and its callouts per side, without repeating a title in a dark band

#### Scenario: Compact controller tabs
- **WHEN** Runtime is compact on a Headset app with Controllers selected
- **THEN** both applicable drawings and the shared schema control are accessible in Application below Runtime without a separate Right or Left tab
