## ADDED Requirements

### Requirement: Controller hit dots face the eye above scene depth

The headset controller hit dot SHALL face the current eye as it is rendered, without depth testing or depth writing, and SHALL render above scene depth. Its existing radius and colours SHALL remain unchanged.

#### Scenario: An oblique controller points at a surface
- **WHEN** a controller ray meets a surface at an oblique angle
- **THEN** its hit dot faces each eye and is not hidden behind the surface
