## MODIFIED Requirements

### Requirement: Logical Hand input

The application Input selector SHALL offer Hand alongside Mouse and Keyboard rather than individual skeleton providers. A new Hand choice SHALL require an installed, enabled provider compatible with the execution context. Where no compatible source runs, Hand SHALL NOT be shown, and a saved Hand choice SHALL be kept for contexts that run it.

#### Scenario: Installed native source
- **WHEN** an enabled native skeleton provider is installed for a native application
- **THEN** Input offers Hand and does not offer that provider as a separate input kind

#### Scenario: No compatible source
- **WHEN** no installed enabled source supports the application's execution context
- **THEN** Hand is not offered or shown, and a saved Hand selection stays saved and is offered again in a context that runs it
