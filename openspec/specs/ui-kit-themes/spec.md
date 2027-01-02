# ui-kit-themes Specification

## Purpose

Allows consuming apps to choose complete UI Kit mesh styles independently while retaining the reference layout, input behavior and resource lifecycle.

## Requirements

### Requirement: Themes supply complete visual styles

A UI Kit theme SHALL supply geometry, material, state-colour and applicable typography styling for every public control and visual primitive. The built-in Default, Accent, Glass and Hardware themes SHALL cover every supported variant. Accent, Glass and Hardware SHALL visibly differ in mesh profiles and material treatment, not only colours. A saved selection of the retired Chamfer style SHALL resolve to Accent.

#### Scenario: Complete themed control collection
- **WHEN** an app uses Board, pill and round text/icon Buttons, Switch, Segmented, continuous and stepped Sliders, Dial, Trackball, Dialog, Label, Icon and GlassEdge with any built-in theme
- **THEN** every element, title/status, feedback cue and internally owned Close control uses a complete coherent style without missing visual roles

#### Scenario: Geometry-style difference
- **WHEN** corresponding Default and Accent controls are shown in matching rest and active states
- **THEN** Accent presents solid accent capsules and pucks with soft fillets, a faceted sample-head trackball model, controls without wells, a solid satin dialog panel, a capsule segmented control, an upright capsule slider thumb with one white line and a slider that fills inside its dark channel, with consistent satin materials and legible feedback

#### Scenario: Glass style
- **WHEN** controls are shown with Glass
- **THEN** buttons and the dial are clear, blurred glass lighter than what is behind them with a bright edge and a soft contact shadow; sliders, switches and tabs share one dark recessed channel style with white knobs concentric with the channel ends and a light slider fill that hides behind the knob at zero; only the selected tab shows a highlight; and the dialog is a frosted sheet

#### Scenario: Hardware style
- **WHEN** controls are shown with Hardware
- **THEN** buttons are dark square keys in bezels with a lit outline, the switch is a housing with a thumb block and a state light strip, tabs are keys with bottom light strips lit when selected, the dial is a knob with a light pointer and radial ticks lit up to its value, and the slider is a rail with a block thumb carrying a light slot the size of the dial pointer

#### Scenario: Text and icons on Accent bodies
- **WHEN** a Button shows text or an icon on its solid accent body with Accent
- **THEN** the text and icon use the theme's ink for control bodies, while text elsewhere keeps the Default metrics and colour

#### Scenario: Retired Chamfer selection
- **WHEN** a project or app has Chamfer saved as its theme
- **THEN** it opens with Accent

#### Scenario: Invalid style selection
- **WHEN** a consumer supplies an unknown theme identifier or an incomplete theme definition
- **THEN** selection fails clearly without destroying the current visuals, interaction state or owned-resource accounting

### Requirement: Default preserves the reference appearance

Omitting a theme SHALL select Default and retain the existing appearance, authored geometry/materials, text metrics and visual animation, apart from the round icon and disabled light updates that apply to every theme. Default comparisons in deterministic views SHALL be byte-identical to the reference using matching rendering conditions. Theme support SHALL NOT change product renderer settings to satisfy this guarantee.

#### Scenario: Deterministic Default rendering
- **WHEN** reference and themed builds use matching viewport, camera, fixed clock, assets, input state and deterministic rendering configuration
- **THEN** their Default picture bytes match in mono perspective, orthographic and stereo, including controls, variants, applicable states and consuming app views, apart from the round icon and disabled emission updates

#### Scenario: Proof-only antialias control
- **WHEN** a proof harness identically disables antialiasing in reference and themed builds to eliminate measured nondeterminism
- **THEN** deterministic Default pairs remain byte-identical while the runnable apps retain their original renderer defaults

#### Scenario: Existing imperative consumer
- **WHEN** an existing non-component app imports UI Kit and uses its prior constructor forms without theme options
- **THEN** it retains Default behavior and rendering without requiring the component framework or a provider

### Requirement: Theme selection is scoped and declared per consuming app

Apps SHALL select themes through a scoped provider or controlled prop, with a side-effect-free per-app default. Explicit selections SHALL override inheritance, then app defaults. Omission SHALL fall back to Default without global state or automatic persistence. Saved project selections SHALL use the scene prop; a declared panel selector SHALL live inside App, outside the scene and Run presets.

#### Scenario: Real consuming apps
- **WHEN** UI Kit or Launcher runs with Default or Accent
- **THEN** its controls use that theme within its single runtime and no selector, message or button appears in the scene
- **AND** the app's declared selector is inside App, never a UI KIT tab, and a Run preset apply or reset does not change it

#### Scenario: Nested and independent consumers
- **WHEN** two consuming subtrees choose different themes and one changes or removes its override
- **THEN** only the affected subtree re-resolves its visuals, app defaults do not mask an explicit surrounding choice and unrelated state remains independent

#### Scenario: Declared default import
- **WHEN** a consumer imports either app's declared theme default and reusable scene without mounting them
- **THEN** it can read the default identifier and supply a controlled selection without starting a renderer, timer, network request or device

#### Scenario: Imperative selection
- **WHEN** a non-component consumer supplies a theme at construction or changes an existing object's theme
- **THEN** the same built-in styles and visual-only switching behavior are available without a provider dependency

#### Scenario: Saved consuming-project selection
- **WHEN** Launcher starts with an explicitly saved UI Kit theme or receives it through a supported live-settings path
- **THEN** the existing scene prop selects that theme for Launcher only, without changing UI Kit's default declaration or introducing theme-selection UI inside Launcher

### Requirement: Themes preserve layout and interaction parity

Themes SHALL NOT change target sizes, poke depths/travel, pinch anchors, volume bounds, layout anchors, timing, sounds, input arbitration or event/value semantics. Visual proportions and typography SHALL fit the reference allocation without reflow, overlap or unusable contact surfaces, except the Glass slider channel. All themes SHALL support identical mouse and hand-only behavior in mono and stereo.

#### Scenario: Paired input replay
- **WHEN** matching mouse and Mouse-disabled sampled-hand sequences exercise every control and behavior variant in perspective, orthographic and stereo
- **THEN** all themes produce equal ordered event traces, sources, values, capture/release behavior and sound triggers, with expected positive activations

#### Scenario: Full variant semantics
- **WHEN** any theme is used for segmented latch/momentary/reselection modes, slider detents, dial rotation, free/axis-locked trackball operation or dialog blocking and Close
- **THEN** existing behavior, interaction feel and target arbitration remain unchanged

#### Scenario: Contact and layout bounds
- **WHEN** a theme changes bevels, thickness, shape or typography
- **THEN** the original control footprint, contact plane, target envelope, text allocation and app layout remain usable without repositioning neighboring components

#### Scenario: Glass slider channel
- **WHEN** a Glass slider is shown at any value
- **THEN** its channel extends at most 7.5 mm past the original track at each end and the knob sits inside it at both ends

#### Scenario: Stereo hand and pointer overlap
- **WHEN** off-centre stereo hands operate controls while physical capture and emulated pointer input overlap
- **THEN** SDK projection/capture rules remain authoritative and no theme creates duplicate activation or re-enables native Mouse input when disabled

### Requirement: Runtime theme switching retains live state

Changing a mounted object's theme SHALL replace visuals without reconstructing its interaction identity, resetting state or emitting input events. Existing held interactions SHALL continue against stable targets. App state, enabled/visible/compact options and explicit visual overrides SHALL survive. Ordinary disable/removal SHALL retain existing clean cancellation semantics.

#### Scenario: Held visual replacement
- **WHEN** selection changes during a mouse press, hand poke, pinch drag or trackball grab
- **THEN** the same control and targets retain capture, pose, value and callbacks through release without a synthesized activation or duplicated registration

#### Scenario: Open dialog and rotating object
- **WHEN** selection changes while a dialog is open or a trackball is rotating
- **THEN** the dialog's blocker/Close state and animation and the trackball's quaternion, velocity, axis and totals remain intact

#### Scenario: Consuming app continuity
- **WHEN** Launcher's theme changes during catalog refresh, paging or an accepted launch
- **THEN** catalog state, page/tilt progress, release delay, navigation deadline and accepted URL are neither restarted nor cancelled by theme replacement

#### Scenario: Disabling or removing a themed object
- **WHEN** a themed object is disabled or removed while captured
- **THEN** existing cancellation rules release it cleanly without later callbacks on retired visuals or an invented click

### Requirement: Visual replacement releases only owned resources

A theme switch SHALL dispose retired owned geometry, materials and textures exactly once and SHALL NOT dispose borrowed inputs, consumer children or the SDK renderer. Repeated switching, development replay and final teardown SHALL leave bounded resources and one live update/registration owner per object. Failed replacement SHALL retire staged resources without damaging the current visuals.

#### Scenario: Repeated switches and final teardown
- **WHEN** controls repeatedly switch Default to Accent and back, including dynamic slider fill and nested dialog controls, then unmount twice
- **THEN** superseded resources retire once, live resource/target counts remain bounded and final teardown leaves no owned targets, callbacks or graphics resources

#### Scenario: Borrowed resource survival
- **WHEN** an object with caller-supplied texture maps or caller-added children changes theme or is removed
- **THEN** those borrowed resources and sibling instances remain usable while only the object's owned visual resources are released

#### Scenario: Callback and development updates
- **WHEN** callbacks change, strict development effects replay or hot replacement occurs under a provider
- **THEN** the latest callbacks receive live events, no extra frame loop or duplicate Close update starts and retired callbacks cannot run after cleanup

### Requirement: Rows share a title line and disabled controls hide input cues

A control SHALL accept a title offset below its centre, so controls of different sizes in one row share a title line, without changing their targets. A disabled trackball SHALL hide its axis guide and show it again when enabled.

#### Scenario: Middle row of the showcase
- **WHEN** the round Button, Trackball and Dial share a row with one title offset
- **THEN** their titles and statuses sit on one line while their centres stay aligned

#### Scenario: Controls turned off
- **WHEN** the trackball is disabled
- **THEN** its axis guide fades out, and it returns when the trackball is enabled again

### Requirement: Disabled controls turn their lights out

A disabled control SHALL fade its emissive lights to off together with its disabled look, in every theme: Hardware lights go dark and its housings grey, and Glass dims and loses its edge light and colour. Enabling the control SHALL restore them. Status lines SHALL use the theme's muted text colour.

#### Scenario: Interactable off
- **WHEN** the UI Kit showcase turns Interactable off with Hardware or Glass
- **THEN** every other control's lights are off and its bodies clearly read as disabled, and turning it on restores them

### Requirement: Round Button icons share the dial line weight

In every theme a round Button's icon SHALL be 90 % of its former 22 mm size, and its stroke SHALL be as wide as that theme's dial pointer.

#### Scenario: Icon on a round Button
- **WHEN** a round Button shows an icon with any built-in theme
- **THEN** the icon is 19.8 mm across and its lines are as wide as the dial's pointer in that theme

### Requirement: Accent colour is adjustable

The Accent theme SHALL be buildable around any `#rrggbb` accent colour, keeping its id, so bodies and the selected key take that colour, hover and press a lighter tint of it, and the slider fill a half-white blend. The default colour SHALL reproduce Accent exactly. The UI Kit app SHALL expose that colour as an Accent color setting shown only while Accent is chosen.

#### Scenario: Orange accent
- **WHEN** the UI Kit app runs with Accent and the Accent color `#ff6a3d`
- **THEN** every Accent body, the selected key and the lit dial tick are orange, with unchanged layout and interaction

#### Scenario: Other themes
- **WHEN** Glass, Hardware or Default is chosen
- **THEN** the Accent color setting is hidden and has no effect

### Requirement: Stepped sliders can name their steps

A stepped slider SHALL accept step names. The number of names SHALL set the number of steps, each name SHALL appear above its step with the chosen one in the theme accent, and the status SHALL read the chosen name. A stepped slider without names SHALL keep its step count status.

#### Scenario: Named steps
- **WHEN** a slider is made with the names Pose, Mesh and Both and its handle moves to the last step
- **THEN** it has three steps, its change event reports step 2 and its status reads Both

#### Scenario: Names below the track
- **WHEN** a stepped slider is made with its step names placed below
- **THEN** each name sits under its step, between the thumb and the title line, and the title keeps its row position

#### Scenario: Tapping a step
- **WHEN** a finger or the mouse taps a step dot on a stepped slider's track, away from the thumb
- **THEN** the thumb moves to that step without lifting into its held state, showing a touch ring or emitting grab, and dragging from the track does not move it

#### Scenario: Finger over a step
- **WHEN** a finger hovers or presses on a stepped slider's track
- **THEN** the touch ring sits on the centre of the nearest step dot rather than under the fingertip

### Requirement: Dialogs can show loading progress

A dialog SHALL optionally show loading progress: a bar in the theme's slider styles filled from its left edge to a value from 0 to 1, or a round turning spinner while progress is unknown. A dialog made not closable SHALL have no Close button and close only from code. Its body text SHALL be replaceable while open.

#### Scenario: Loading sheet
- **WHEN** a dialog made not closable with progress opens and its progress is set to 0.5
- **THEN** no Close button shows or accepts input, the left half of the bar is filled and the dialog stays open until code closes it

#### Scenario: Unknown progress
- **WHEN** a loading dialog's progress is unknown
- **THEN** a round spinner turns in place of the bar, and the bar returns empty from its left edge once progress is known

### Requirement: The UI Kit scene's stepper can be replaced

The UI Kit scene SHALL accept a replacement for its bottom-left stepped slider with a title, step names and their side, an initial step and a step callback, placed at the same position and length so the layout is unchanged. Without a replacement the scene SHALL keep its five-step slider. The scene MAY reveal its controls by flying them in from outside the view.

#### Scenario: Revealed controls
- **WHEN** an app renders the UI Kit scene with reveal on
- **THEN** each control starts outside the view along its direction from the centre and settles exactly in its place, one after another

#### Scenario: Stepper without drawn names
- **WHEN** the replacement stepper's names are hidden
- **THEN** no step names are drawn and its status line still names the chosen step

#### Scenario: Replaced stepper
- **WHEN** an app renders the UI Kit scene with a stepper named Pose, Mesh and Both
- **THEN** that stepper stands where the stepped slider stood, every other control keeps its position, and choosing a step calls back with its index

### Requirement: Controls rest on one base plane

Every UI Kit control SHALL rest on one base plane: Button caps are 17 mm, as deep as the Dial knob, and stand on it, and the Dial knob stands on it. A Button press SHALL move the face in 4.5 mm and never behind the plane.

#### Scenario: Press a Button
- **WHEN** a Button is pressed fully
- **THEN** its face moves in 4.5 mm and stays in front of the base plane

#### Scenario: Button beside a Dial
- **WHEN** a Button and a Dial stand side by side
- **THEN** the Button's face is as far in front of the base plane as the Dial knob's

### Requirement: The UI Kit provides a glass card

The UI Kit SHALL provide a content card drawn on the Board's surface in the kit's type, with a title, a wrapped body
and up to three actions.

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

### Requirement: Button cap glyphs support pressed ink

A UI Kit theme SHALL optionally specify `onCapPressed` for Button cap labels and icons. Ink SHALL blend with the visible held and return travel and settle back to normal after release, cancellation or disable, subject to the existing disabled fade. Omitting the token SHALL preserve the existing ink. This styling SHALL NOT change Button input or travel.

#### Scenario: Light Glass cap held down
- **WHEN** a pill Button with a label or a round Button with an icon is fully held in the stock Glass showcase
- **THEN** its cap glyph uses dark grey pressed ink with at least 4.5:1 contrast for the label and 3:1 for the icon against the rendered light cap in the showcase

#### Scenario: Press ends without lingering ink
- **WHEN** a Button is released or cancelled, or disabled while held
- **THEN** the cap glyph returns to unpressed ink as the cap returns, with the usual disabled fade when applicable and no stuck pressed tint after re-enable

#### Scenario: Custom and legacy ink
- **WHEN** a Button is held with a custom theme that supplies `onCapPressed`, including a theme applied mid-press
- **THEN** the cap glyph uses the supplied pressed ink at full travel without changing capture or tinting the title or status

#### Scenario: Theme without pressed ink
- **WHEN** the current theme omits `onCapPressed`
- **THEN** its cap glyph keeps the pre-existing ink throughout the press, including themes with non-white accents

### Requirement: The UI Kit provides a text field

The UI Kit SHALL provide a TextField control, in the runtime and as a React component exported through `@app/ui-components`, with one line or several, a title above its left edge, a placeholder and a hint line under the well. It SHALL draw with the same layout in the Default, Accent, Glass and Hardware themes, and the UI Kit showcase SHALL show one.

#### Scenario: One layout in every theme
- **WHEN** a field is drawn in the Default, Accent, Glass and Hardware themes
- **THEN** its title, well and hint sit in the same places in each

### Requirement: A text field shows its state

The hint SHALL read Required while an empty required field is not focused, Type or speak while it is focused, `Dictating · say "Done" to finish` while it is dictated into, or a red error. A focused field SHALL show a blinking caret and a focus ring, and a clear button while it holds text. Words still being heard SHALL be dimmer than final text until they are final.

#### Scenario: The Accent look
- **WHEN** a field is focused in the Accent theme
- **THEN** its well stays the dark blue well with a focus ring around it, and an error ring keeps its red

### Requirement: A focused text field takes the desktop keyboard

On a desktop a focused field SHALL take the computer's keyboard: letters type, Backspace deletes, Tab or Enter moves to the next field, Shift+Enter adds a line to a field of several lines and Esc leaves. A field SHALL take no keys while it is not focused.

#### Scenario: Typing and moving on
- **WHEN** a field is focused and Ann is typed, then Enter is pressed
- **THEN** the field holds Ann, it loses focus and the next field has it

#### Scenario: Leaving
- **WHEN** a focused field has the keyboard and Esc is pressed
- **THEN** it loses focus and listens to no more keys

### Requirement: The UI Kit provides an on-screen keyboard

The UI Kit SHALL provide a Keyboard control, in the runtime and as a React component, with QWERTY letters, shift, backspace, 123 for digits and symbols, comma, space, period and Done. It SHALL be drawn from the kit's own parts in the Default, Accent, Glass and Hardware themes, and the UI Kit showcase SHALL show one.

#### Scenario: Every theme draws it
- **WHEN** the keyboard is drawn in the Default, Accent, Glass and Hardware themes
- **THEN** it shows the same keys in the same places, tilted toward the person

### Requirement: The keyboard shows in a headset while a text field has the focus

The keyboard SHALL show while a text field has the focus in a headset session and hide when the field is left. It SHALL never show on a desktop, unless the app asks it to show whenever a field has the focus.

#### Scenario: Desktop
- **WHEN** a text field is focused on a desktop
- **THEN** the keyboard is not shown

#### Scenario: Headset
- **WHEN** a text field is focused in a headset session and then left
- **THEN** the keyboard shows and then hides

### Requirement: A poke or a ray types on the keyboard

A hand poke or a controller ray on a key SHALL type it into the focused field, and Done SHALL leave the field.

#### Scenario: A poke and a ray
- **WHEN** a hand pokes a letter and a controller ray presses another, then presses Done
- **THEN** both letters are in the field, with the sources hand and controller, and the field loses focus

### Requirement: The UI Kit provides swatches and option tiles

The UI Kit SHALL provide Swatches (round color chips, one picked with a ring, each with a label) and OptionTiles (cards with a slowly turning 3D model, a name and a caption; the picked one has a ring and a check). Each SHALL be a React component exported through `@app/ui-components`, draw in the Default, Accent, Glass and Hardware themes, and appear in the UI Kit showcase.

#### Scenario: Picking a tile
- **WHEN** a tile is pressed
- **THEN** it gets the ring and the check and the others lose them

### Requirement: The UI Kit provides a step bar and a stepper

The UI Kit SHALL provide StepBar (numbered steps; done steps show a check and go back when pressed; steps not reached stay disabled) and Stepper (minus, number and plus within a range), as React components exported through `@app/ui-components`, in all four themes and in the showcase.

#### Scenario: A step not reached
- **WHEN** a step bar has reached step 2 of 4 and step 4 is pressed
- **THEN** nothing changes and step 4 stays disabled

#### Scenario: A stepper at its end
- **WHEN** a stepper holds its maximum and plus is pressed
- **THEN** its value stays at the maximum

### Requirement: A control's title can sit above it

A control SHALL offer a title-above layout in which its title sits above its left edge and its value on the right.

#### Scenario: Title above
- **WHEN** a swatches control is drawn with the title-above option
- **THEN** its title is left-aligned above the well and its status is right-aligned on the same line

### Requirement: The Control base draws a highlight ring

Any kit control SHALL be able to show a ring around its body, which the Voice Assistant uses to mark a control it set.

#### Scenario: The ring hugs the body
- **WHEN** a control is highlighted
- **THEN** the ring surrounds its body and not its title or status line

### Requirement: Small controls stay tidy in a layout

A Switch whose title is above it SHALL say only On or Off in its status, and a Label with no text SHALL take no more room than its empty canvas. A StepBar's React props SHALL accept `lockAtEnd`.

#### Scenario: A switch under a title above
- **WHEN** a Switch with its title above is drawn narrow
- **THEN** its status does not overlap its title

### Requirement: A title above a control leaves a bare value

With its title above, Swatches, Segmented, OptionTiles, Slider and Stepper SHALL show only the value as their status (Gold, 5 of 10, 2 gifts), and the longer status again when the title is below. A Stepper takes an optional unit word, one text or one and many.

#### Scenario: Title above and below
- **WHEN** a stepper of 2 with the unit gift or gifts has its title set above and then below
- **THEN** its status reads 2 gifts and then Value: 2

### Requirement: A press outside a text field leaves it

A press outside the focused field SHALL leave it as Esc does: its ring goes, the headset keyboard hides and its text
stays. Outside SHALL be the empty panel, anything on it that is not a control and the space around it, by mouse,
touch, controller ray, hand ray or hand poke. The field, its clear button, the keyboard and parts an app keeps for the
field SHALL NOT be outside. Nothing SHALL focus the field again by itself.

#### Scenario: The empty panel or beside it

- **WHEN** a field holding Anna is focused and the mouse, a controller ray or a hand's ray presses the empty panel or the space beside it
- **THEN** the field loses focus with that source, still holds Anna, and stays unfocused

#### Scenario: A fingertip through the glass

- **WHEN** a fingertip that touches no control is pushed through the glass while a field is focused
- **THEN** the field loses focus with the source hand, and a fingertip in front of the glass changes nothing

#### Scenario: Another control or another field

- **WHEN** a field is focused and a button or another field is pressed
- **THEN** the field loses focus, the button is clicked by the same press, and the other field is focused

#### Scenario: Parts of the field and the keyboard

- **WHEN** the focused field, its clear button, a key or the keyboard's tray is pressed
- **THEN** the field keeps the focus, the clear button empties it and the key types into it
