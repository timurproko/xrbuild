# voice-assistant Specification

## Purpose

Lets people operate an app with typed commands that are checked against the controls the app shows and then run as the same action a click performs.

## ADDED Requirements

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

### Requirement: Developer view replays phrases

When the Developer view setting is on, the app SHALL offer typed input, a log, the declared controls and a replay of about 120 phrases in five languages that reports accuracy per language and command kind against 90% for English and 80% for the others.

#### Scenario: Replay
- **WHEN** the replay runs
- **THEN** a table of accuracy per language and command kind and the model time per sentence is shown
