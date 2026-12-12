## ADDED Requirements

### Requirement: Delivered-input privacy documentation

Recorder documentation SHALL warn that clips may contain what was typed. The observation seam SHALL carry all delivered typing without field classification or filtering. Publishing it SHALL NOT enable digital recording, add a visible track surface or alter existing clips/settings.

#### Scenario: Seam available without clip integration
- **WHEN** the Desktop delivered-input producer is installed but the later digital capture adapter is absent
- **THEN** documentation reports that distinction and Record does not silently start recording digital tracks

#### Scenario: Diagnostics and shipping
- **WHEN** the producer reports a fault or an app is packaged/exported
- **THEN** no typed payload or transient observation buffer enters routine logs or shipped output, and fixtures contain synthetic text only
