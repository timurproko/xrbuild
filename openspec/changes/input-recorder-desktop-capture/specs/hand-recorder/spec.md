## ADDED Requirements

### Requirement: Delivered-input privacy documentation

Recorder documentation SHALL warn that the Desktop observation seam transiently carries app-typed text, potentially including password/secure input, and that future local clips/partials in the integration home's recordings directory may contain what the user typed. It SHALL distinguish sensitivity metadata from a future refusal/redaction decision. Publishing the seam SHALL NOT enable digital recording, add a visible track surface or alter existing clips/settings.

#### Scenario: Seam available without clip integration
- **WHEN** the Desktop delivered-input producer is installed but the later digital capture adapter is absent
- **THEN** documentation reports that distinction and Record does not silently start recording digital tracks

#### Scenario: Secure-input handling remains undecided
- **WHEN** the producer labels app input secure or unknown
- **THEN** documentation describes the classification and pending capture-policy decision without claiming automatic redaction, refusal or complete secret detection

#### Scenario: Diagnostics and shipping
- **WHEN** the producer reports a fault or an app is packaged/exported
- **THEN** no typed payload or transient observation buffer enters routine logs or shipped output, and fixtures contain synthetic text only
