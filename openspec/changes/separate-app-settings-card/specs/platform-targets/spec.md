## MODIFIED Requirements

### Requirement: Feature-owned tabs follow effective selections

Settings SHALL hide feature sections and rows that are inapplicable to the current Run platform and its inputs. The App card SHALL remain visible independently of the Settings tabs. If an active feature tab disappears, the panel SHALL select a visible fallback. A failed edit SHALL restore the accepted field values and their feature visibility.

#### Scenario: Edit headset Input while a mapping tab is active
- **WHEN** Controllers is unticked in General while the App card shows controller mappings
- **THEN** both mappings disappear from App, App stays visible and General stays selected with Input available
- **AND** enabling Controllers restores the mapping groups inside App, not as separate tabs

#### Scenario: Change the Headset Build preset
- **WHEN** the person applies a current-platform preset with different Controller intent while on Build
- **THEN** the applicable mapping groups in App follow that intent
- **AND** a refused change restores the prior input and groups without changing the Build target

#### Scenario: Other platforms use the same feature rule
- **WHEN** Mouse or Hands is not applicable to the effective input or platform
- **THEN** its settings tab is absent with no not-applicable state, and a formerly selected hidden tab is not restored on reload without being selected again
