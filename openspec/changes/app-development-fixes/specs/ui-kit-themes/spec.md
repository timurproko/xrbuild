## ADDED Requirements

### Requirement: The UI Kit provides a guide bar for instructions

The UI Kit SHALL provide a frosted guide bar that apps dock at the bottom of their stage: a gesture icon, a small
uppercase verb over the instruction sentence, an optional detail, an optional Next button and an optional progress fill
inside the bar, with pressable targets for hands and the mouse.

#### Scenario: An instruction with progress

- **WHEN** an app shows a guide bar with a label, a text, a gesture icon and progress 0.5
- **THEN** the bar shows the icon, the uppercase verb over the sentence and a fill along half its lower edge, inside the bar

#### Scenario: Next and detail

- **WHEN** the user presses the Next button or the chevron with a fingertip or the mouse
- **THEN** the bar emits `next`, or opens its detail above the bar

#### Scenario: A hidden bar

- **WHEN** the app hides the bar
- **THEN** it slides out and takes no input

### Requirement: The UI Kit provides a glass card and gesture icons

The UI Kit SHALL provide a frosted content card with a title, a wrapped body and up to three actions, and line icons
for the press, wipe, grab, rotate and pinch gestures.

#### Scenario: A card action

- **WHEN** the user presses a card's action
- **THEN** the card emits `action` with that action's index and text

### Requirement: Glass panes keep the background's colour

The Board and Dialog glass SHALL blur the background without desaturating it, so their tint and the colours behind them
show through.

#### Scenario: A tinted board

- **WHEN** an app gives a Board a colour
- **THEN** the board keeps that colour and the background's colours under it
