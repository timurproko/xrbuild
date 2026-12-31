# voice-assistant Specification

## ADDED Requirements

### Requirement: Common commands are understood by rules before the model

Voice Assistant SHALL read common commands in English, Russian, Ukrainian, Polish and German by rules before it asks the commands model, using the names the app declared. A sentence the rules do not fully understand SHALL go to the model, and a rule SHALL NOT pick between controls that fit equally.

#### Scenario: A common command
- **WHEN** a sentence such as "Make it blue" is typed on a screen with a Color choice
- **THEN** the choice changes without the model being asked

#### Scenario: A command the rules do not know
- **WHEN** a sentence names something the rules do not understand
- **THEN** the model is asked and nothing changes before it answers

### Requirement: The model runtime is checked before it runs

The model runtime SHALL be loaded only when its files match the SHA-256 digests of the release the app was tested with.

#### Scenario: A changed runtime file
- **WHEN** a runtime file's bytes differ from the pinned digest
- **THEN** the model does not load and the person is told the file is not the tested release
