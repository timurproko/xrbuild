# voice-assistant Specification

## Purpose

Lets people operate an app with typed commands that are checked against the controls the app shows and then run as the same action a click performs.

## Requirements

### Requirement: Apps opt in and others load nothing

Voice Assistant SHALL be a library app that an app takes through a package dependency and a `componentLibraries` entry. An app without the entry SHALL contain no Voice Assistant code, model runtime or worker.

#### Scenario: Launcher
- **WHEN** Launcher is built for production
- **THEN** its output holds no Voice Assistant module

### Requirement: Commands are checked before they run

Each command the model proposes SHALL be validated against the registered, currently visible and enabled controls and their ranges. A command that fails validation SHALL NOT run. An unsure result SHALL follow the app's When unsure setting.

#### Scenario: Unknown or out-of-range command
- **WHEN** the model names a control that is not shown, or a value outside its range
- **THEN** nothing changes and the person is told why

### Requirement: Actions follow the click path and can be undone

A validated command SHALL run through the handler a click would call. One sentence SHALL be one undo step, and a button press SHALL be reported as not undoable.

#### Scenario: Undo
- **WHEN** a sentence changed two controls and the person says undo
- **THEN** both return to their earlier values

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

### Requirement: Developer view replays phrases

When the Developer view setting is on, the app SHALL offer typed input, a log, the declared controls and a replay of about 120 phrases in five languages that reports accuracy per language and command kind against 90% for English and 80% for the others.

#### Scenario: Replay
- **WHEN** the replay runs
- **THEN** a table of accuracy per language and command kind and the model time per sentence is shown

### Requirement: The test app fits its window

The test app SHALL lay out each state as an aligned grid of UI Kit controls that fits whole inside the part of the panel the window shows, at any window shape, with no two parts overlapping. Its controls SHALL show no status line, and each SHALL start at the value the summary states.

#### Scenario: A window of another shape than the display
- **WHEN** the test app runs in a window about 4:3, much wider or narrower than the display
- **THEN** its title, summary and every control of either state are drawn whole and apart

#### Scenario: Glow agrees with the summary
- **WHEN** the test app opens with glow at 50%
- **THEN** the Glow dial stands at 50%

### Requirement: Its settings tab reads Voice

Voice Assistant SHALL name its library settings Voice in a consuming app's App card, while the app keeps the name Voice Assistant.

#### Scenario: App card
- **WHEN** Voice Assistant is selected in the panel
- **THEN** its settings tab reads Voice
