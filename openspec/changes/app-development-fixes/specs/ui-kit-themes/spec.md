## ADDED Requirements

### Requirement: The UI Kit provides a guide bar for instructions

The UI Kit SHALL provide a slim guide bar of the Board's frosted glass that apps dock at the bottom of their stage: a
gesture icon, an optional small uppercase eyebrow over a larger instruction line, an optional detail, the kit's round
Next and chevron Buttons and an optional progress meter inside the bar, with pressable targets for hands and the mouse.

#### Scenario: An instruction with progress

- **WHEN** an app shows a guide bar with a label, a text, a gesture icon and progress 0.5
- **THEN** the bar shows the icon, the uppercase verb over the sentence and an accent capsule centred under the content with equal margins, half filled, inside the bar

#### Scenario: One sentence

- **WHEN** an app shows a guide bar with a text and no label
- **THEN** the sentence stands alone on the bar's axis and the bar is wide enough for it

#### Scenario: Progress completes

- **WHEN** the progress reaches 100%
- **THEN** the whole fill brightens gently without a glow, a check replaces the gesture icon and the bar emits `complete` once, playing no kit sound unless the app opts in

#### Scenario: Next and detail

- **WHEN** the user presses the Next button or the chevron with a fingertip or the mouse
- **THEN** the bar emits `next`, or opens its detail above the bar

#### Scenario: A hidden bar

- **WHEN** the app hides the bar
- **THEN** it fades out and takes no input

#### Scenario: One glass language

- **WHEN** a theme draws a Board and a guide bar in its dark tone
- **THEN** the bar's glass has the Board's material, transmission and roughness

#### Scenario: Light frosted bar

- **WHEN** a glass theme draws a guide bar in its default light tone over a dark scene
- **THEN** the bar keeps the Board's frost with a pale tint and dark ink, reading as light frosted glass

#### Scenario: Released once

- **WHEN** a guide bar is disposed, once or twice
- **THEN** every geometry, material and texture it built, its hidden base labels included, is released exactly once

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

### Requirement: The UI Kit animates gestures with the app's hand model

The UI Kit SHALL provide a gesture hand that plays an app-supplied skinned hand model's clip for press, wipe, grab,
rotate or pinch in a holographic look inside a lens, and the guide bar SHALL show it in its icon slot for content with
a gesture. The kit SHALL ship no hand model and SHALL fall back to the line icon without one.

#### Scenario: The app supplies a model

- **WHEN** an app sets a hand model and shows a guide bar with the gesture wipe
- **THEN** once the model has loaded the bar's icon slot shows the hand playing its wipe clip, clipped to the lens

#### Scenario: No model

- **WHEN** no model is set, or it fails to load
- **THEN** the bar shows the gesture's line icon

#### Scenario: A new gesture

- **WHEN** the instruction changes to another gesture
- **THEN** the hand crossfades to that gesture's clip

#### Scenario: The user's own view

- **WHEN** the hand plays with the default orientation
- **THEN** it is turned half a turn about its vertical, as the user sees their own hand from behind

#### Scenario: Smooth loop

- **WHEN** the gesture loops
- **THEN** the clip time changes continuously, easing to rest at every turn and clip end, with no pop
