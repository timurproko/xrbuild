## ADDED Requirements

### Requirement: Private HDR measurement rendering
A privately stamped headset VR test SHALL show its saved Color until its selected HDR panorama is ready, then draw that panorama behind the app. A Color package SHALL carry no panorama; a test HDR package SHALL carry only its selected panorama and required notices. Ordinary Environment controls SHALL remain Color-only.

#### Scenario: An HDR panorama loads
- **WHEN** a private headset VR test starts with an HDR preset and its panorama is not ready
- **THEN** the saved Color is shown until the panorama is ready
- **AND** an obsolete panorama load cannot replace a newer choice

#### Scenario: A Color package is built
- **WHEN** the comparison prepares the Color variant
- **THEN** no HDR panorama is included
