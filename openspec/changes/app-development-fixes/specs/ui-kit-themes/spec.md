## ADDED Requirements

### Requirement: The UI Kit provides a guide bar for instructions

The UI Kit SHALL provide a slim guide bar of the Board's frosted glass that apps dock at the bottom of their stage. It SHALL centre the instruction, optional uppercase eyebrow and optional edge meter as one column on the full bar's midpoint, independent of the gesture and optional round Next and detail buttons. The bar and buttons SHALL accept hands and mouse.

#### Scenario: An instruction with progress

- **WHEN** an app shows a guide bar with a label, a text, a gesture icon and progress 0.5
- **THEN** the small tracked accent eyebrow sits over the larger instruction in the kit font and the rounded track is centred under the centred instruction at about half its width, with balanced outer padding and clear space below the sentence
- **AND** the subtly shaded accent fill eases from the left to half the track without a glowing tip

#### Scenario: Changing the instruction

- **WHEN** the icon, detail, label or meter changes or the kit font finishes loading
- **THEN** the bar grows symmetrically as needed to keep at least 6 mm between the centred column and the well or buttons, scaling the type only at the size limit; removing the meter vertically centres the remaining type

#### Scenario: One sentence

- **WHEN** an app shows a guide bar with text and no label or meter
- **THEN** the sentence stands alone on the bar's axis and the bar is wide enough for it

#### Scenario: Progress completes

- **WHEN** the progress reaches 100%
- **THEN** the whole fill brightens gently without a glow, a matching kit check replaces the gesture by crossfade without moving the text and the bar emits `complete` once after the hold, playing no kit sound unless the app opts in

#### Scenario: Next and detail

- **WHEN** the user presses the Next button or the chevron with a fingertip or the mouse
- **THEN** the bar emits `next`, or opens its detail above the bar

#### Scenario: A hidden bar

- **WHEN** the app hides the bar
- **THEN** it takes no further input and fades out, respecting any active completion hold

#### Scenario: One glass language

- **WHEN** a theme draws a Board and a guide bar in its dark tone
- **THEN** the bar's glass has the Board's material, transmission and roughness

#### Scenario: Light frosted bar

- **WHEN** the glass theme draws the default light bar next to a welcome card in a dark or bright stereo scene
- **THEN** both eyes see the same pale tint, transmission, blur and edge highlight without an extra opaque wash, and the instruction contrasts with the scene

#### Scenario: Multiple guides share a stereo view

- **WHEN** an ArrayCamera draws two guides with separate left and right eye viewports
- **THEN** each guide captures only the active eye and restores the renderer's current viewport and scissor without changing the configured target or canvas bounds

#### Scenario: An object crosses the instruction

- **WHEN** scene geometry, including transparent objects, passes closer to either eye than the guide bar
- **THEN** the default overlay draws the bar last over the blurred scene without depth cuts, while `overlay: false` retains normal scene occlusion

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
rotate or pinch. The guide bar SHALL show the gesture as a close-up filling a shallow glass well without a dark disc or glow. The kit SHALL ship no hand model and SHALL fall back to the line icon without one.

#### Scenario: The app supplies a model

- **WHEN** an app sets a hand model and shows a guide bar with the gesture wipe
- **THEN** once the model has loaded the bar's icon slot shows the hand playing its wipe clip, contained within the slot and distinct from the glass

#### Scenario: No model

- **WHEN** no model is set, it is loading or it fails to load
- **THEN** the bar shows the supplied icon or gesture's line icon at the same optical centre with the kit's stroke weight

#### Scenario: A new gesture

- **WHEN** the instruction changes to another gesture
- **THEN** the hand crossfades to that gesture's clip without a jump in pose, scale or position

#### Scenario: The user's own view

- **WHEN** the hand plays with the default orientation
- **THEN** the user sees the back of their own upright hand, fingers up in the open pose and palm toward the scene, unless the app requests another view

#### Scenario: Smooth loop

- **WHEN** the gesture loops
- **THEN** the visible pose changes continuously, easing to rest at every turn and clip end, with damped wrist travel and no snap

#### Scenario: Reduced motion

- **WHEN** reduced motion is requested without a playback override
- **THEN** the hand holds a representative pose without losing the completion cue

### Requirement: Guide completion stays visible before dismissal

At full progress a shown guide bar SHALL finish its transition to a check, hold the fully visible check for `completeHold` seconds (default 1.2), then start an eased exit and notify `complete` / `onComplete` once. The hold SHALL belong to the component, not an app timer.

#### Scenario: The gesture becomes a check

- **WHEN** a model gesture reaches full progress
- **THEN** a generated rounded 3D check with the hand's colour and rim shading replaces it at the centre of the same stationary glass well; a line gesture instead becomes a matching line check

#### Scenario: An app hides on completion

- **WHEN** the visible bar reaches full progress and the app hides it from `onComplete`
- **THEN** the check crossfades in over 150–300 ms, stays fully visible for 1.2 seconds, then the bar fades out over 150–300 ms with no duplicate exit or callback

#### Scenario: Early hide and custom duration

- **WHEN** a bar with `completeHold` set to 1.5 is told to hide as it reaches 100% and remains mounted at full progress
- **THEN** it stops accepting input immediately but neither the exit nor the completion notification cuts short the transition or the subsequent 1.5 seconds of visible check

#### Scenario: Repeated updates and reuse

- **WHEN** the app continues to supply full progress and shown state across renders after completion
- **THEN** the bar stays dismissed without repeating the event until progress drops or clears and a new completion is possible

#### Scenario: Interrupted completion

- **WHEN** progress drops below full, clears, or the bar is disposed before the hold ends
- **THEN** the interrupted completion leaves no delayed callback or automatic exit that could dismiss a later instruction

#### Scenario: Showcase completion

- **WHEN** the progress example reaches full progress in the UI Kit showcase
- **THEN** it holds the value through the check and exit instead of wrapping to zero, and the user can start it again
