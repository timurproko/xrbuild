# headset-pointer Specification

## Purpose

The Pointer tab of Headset Run settings and the pointer look it controls: ray colour, ray dot, and the hit dot's style, scale and colour, shown in a live preview, saved with Run values and changed while a Headset app runs.

## Requirements

### Requirement: Headset Run has a Pointer tab

Headset Run settings SHALL show Pointer when Hands or Controllers is on, with settings left and the preview right where two columns fit. Pointer SHALL show three groups in order: Controller, with Controller models labelled Style; Ray pointer, with Hand ray as a switch at the right of its heading and one Color for every ray; and Dot, with its switch at the right of its heading and Color, Style and Scale. Stored setting keys and defaults SHALL stay as they were. Display SHALL keep Input.

#### Scenario: Controllers and Hands on
- **WHEN** Hands and Controllers are on
- **THEN** Pointer shows Controller with Style, Ray pointer with the Hand ray switch in its heading and Color, then Dot with its switch in its heading

#### Scenario: Hand ray tooltip
- **WHEN** a person points at the Ray pointer heading's switch
- **THEN** its tooltip says that Hand ray turns on the tracked hands' ray only, and that controllers always point

#### Scenario: Turn Dot off
- **WHEN** Dot is off
- **THEN** Pointer hides the Dot group's Color, Style and Scale and removes the dots at ray endpoints

#### Scenario: No ray is drawn
- **WHEN** Hand ray is off and no controller draws a ray
- **THEN** Ray pointer shows no Color, and turning Hand ray on shows it again with the saved colour

#### Scenario: Only Hands on
- **WHEN** Hands is on and Controllers is off
- **THEN** Pointer shows Ray pointer and Dot, but no Controller group

#### Scenario: Only Controllers on with models Off
- **WHEN** Controllers is on, Hands is off and the controller's Style is Off
- **THEN** Pointer shows Controller and Dot, but no Ray pointer group, and Off's standalone cursor is unchanged

#### Scenario: Neither on
- **WHEN** Hands and Controllers are both off
- **THEN** there is no Pointer tab

### Requirement: The pointer starts as today's look

Without a saved choice, Hand ray SHALL be off, the ray colour #ffffff, the ray Dot on, the dot style filled, Scale 1 and the dot colour #7cc4ff.

#### Scenario: A new Headset app
- **WHEN** a Headset app has no saved pointer values
- **THEN** the Pointer tab shows those values and the page draws them

### Requirement: The pointer look is a Run value

The Run value `headset.pointer` SHALL hold `rayColor` (a #rrggbb colour), `rayDot` (boolean), `dotStyle` (`dot`, `ring` or `ring-dot`), `dotScale` (1 to 5 in steps of 0.1, where 1 is a 5 mm dot) and `dotColor` (#rrggbb). The manifest and portable Run values SHALL refuse any other value. Build and Publish SHALL stamp the resolved look into the page, and a headset page SHALL use today's look for any missing field.

#### Scenario: Saved look is published
- **WHEN** a Headset app with a saved pointer look is published or built
- **THEN** its page carries that look

#### Scenario: Invalid look
- **WHEN** a manifest or portable Run value has an unknown dot style, a bad colour or a scale outside 1 to 5
- **THEN** it is refused with the field named

### Requirement: The preview shows the real ray, dot and model

The Pointer tab SHALL show the illustrated app panel, hand, controller, rays and dot on a transparent canvas: a standalone controller cursor in Off, a ray without a controller body in Simple ray, the full controller in Realistic, and the hand's ray when Hand ray is on. It SHALL follow the selected colours, dot style and scale as the slider moves. Pressing the preview SHALL show the controller trigger press and releasing it SHALL restore it.

#### Scenario: Change Controller models
- **WHEN** a person chooses a different Style under Controller in Pointer
- **THEN** Pointer shows the corresponding illustration without reloading

#### Scenario: Preview follows a choice
- **WHEN** a person changes Hand ray, style or colour, or drags the Scale slider
- **THEN** the preview redraws without reloading

#### Scenario: Hand and controller at one scale
- **WHEN** the preview draws a hand and a realistic controller
- **THEN** the hand is drawn at the controller's real-world scale, a little shorter than the controller, its palm as wide as the controller's head and its middle level with the controller's, with its ray leaving the fingertips

### Requirement: A Headset Run takes Pointer changes live

While a Headset Run plays, Controller models, Hand ray and every pointer look field SHALL stay editable and SHALL change that run only. The panel SHALL not save them, and Stop SHALL discard them. The running page SHALL apply a change within about a second.

#### Scenario: Change during a run
- **WHEN** a person changes the dot style while a Headset Run plays
- **THEN** the running page draws the new style and the saved Run values are unchanged

#### Scenario: Run ends
- **WHEN** the run stops
- **THEN** the next run starts from the saved values

### Requirement: Pointer saves preserve other controls

While saving a Pointer choice or Controller models, the panel SHALL disable the edited field without replacing or disabling unrelated controls that remain applicable. The edited control SHALL become available again when the save settles.

#### Scenario: A dot colour save is pending
- **WHEN** a person chooses a new dot colour and its save has not completed
- **THEN** the Dot group's Color is disabled and the Ray pointer group's Color remains enabled with its current colour
