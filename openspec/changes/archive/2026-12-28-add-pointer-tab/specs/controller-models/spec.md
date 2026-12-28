## ADDED Requirements

### Requirement: Controller models switch at runtime

A page with Controllers on SHALL create its controller models, and SHALL request their files only when Realistic is first in effect. Switching Controller models during a run SHALL show or hide models, and the beam, at once.

#### Scenario: Realistic chosen during a run
- **WHEN** Controller models changes to Realistic while a Headset Run plays
- **THEN** the models load and replace the beam
