## ADDED Requirements

### Requirement: The UI Kit provides a guide bar for instructions

The UI Kit SHALL provide a slim, bright frosted guide bar (height about a sixth of its width, soft shadow, thin edge
highlight) that apps dock at the bottom of their stage: a gesture icon, a small uppercase accent eyebrow over a larger
instruction line, an optional detail, an optional round accent Next button and an optional accent progress fill inside
the bar, with pressable targets for hands and the mouse. Nothing behind the bar shows through it.

#### Scenario: An instruction with progress

- **WHEN** an app shows a guide bar with a label, a text, a gesture icon and progress 0.5
- **THEN** the bar shows the icon, the uppercase verb over the sentence and a fill along half its lower edge, inside the bar

#### Scenario: Next and detail

- **WHEN** the user presses the Next button or the chevron with a fingertip or the mouse
- **THEN** the bar emits `next`, or opens its detail above the bar

#### Scenario: A hidden bar

- **WHEN** the app hides the bar
- **THEN** it fades out and takes no input

#### Scenario: Text behind the bar

- **WHEN** a label lies behind the bar
- **THEN** the bar hides it completely

### Requirement: The UI Kit provides a glass card and gesture icons

The UI Kit SHALL provide a content card drawn on the Board's surface in the kit's type, with a title, a wrapped body
and up to three actions, and Lucide line icons for the press, wipe, grab, rotate and pinch gestures.

#### Scenario: A card action

- **WHEN** the user presses a card's action
- **THEN** the card emits `action` with that action's index and text

#### Scenario: A card next to a Board

- **WHEN** a card and a Board are shown in the same theme
- **THEN** the card's surface uses the Board's material, tint and finish

### Requirement: Glass panes keep the background's colour

The Board and Dialog glass SHALL blur the background without desaturating it, so their tint and the colours behind them
show through.

#### Scenario: A tinted board

- **WHEN** an app gives a Board a colour
- **THEN** the board keeps that colour and the background's colours under it

### Requirement: Glass panels frost text areas enough to read

The Board, Dialog and GlassCard glass SHALL blur what is behind them so that text on them reads on a busy, bright
background, and SHALL offer a frost strength of light, regular (the default) or strong per component and as a kit-wide
default, without the app overriding materials.

#### Scenario: Default frost on a bright scene

- **GIVEN** a glass-theme Board over a bright lab scene
- **WHEN** it is drawn
- **THEN** the shelves and instruments behind it show only as soft colour, and its text reads clearly

#### Scenario: An app chooses the frost

- **WHEN** an app creates a GlassCard with `frost: 'strong'`, or calls `setDefaultFrost('light')` before building its UI
- **THEN** that card, or every panel without its own choice, uses that frost, and keeps it through theme changes
