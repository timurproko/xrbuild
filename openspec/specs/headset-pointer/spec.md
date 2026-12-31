# headset-pointer Specification

## Purpose

The Pointer tab of Headset Run settings and the pointer look it controls: ray colour, ray dot, and the hit dot's style, scale and colour, shown in a live preview, saved with Run values and changed while a Headset app runs.

## Requirements

### Requirement: Headset Run has a Pointer tab

Headset Run settings SHALL show Pointer when Hands or Controllers is on, settings left and preview right where two columns fit, in three groups: Controller, a heading switch shown while Input has Controllers; Ray pointer, a Mode multi-select and an unlabelled colour circle; and Dot, a Mode multi-select, an unlabelled colour circle and round style item, then Scale. Both Modes SHALL end at one edge, their colour circles in one column. Display SHALL keep Input.

#### Scenario: Controllers and Hands on
- **WHEN** Hands and Controllers are on
- **THEN** Pointer shows the Controller switch, Ray pointer's Mode with its colour circle, and Dot's Mode with the colour circle, style item and Scale, and no other switch

#### Scenario: Mode choices
- **WHEN** a person opens Ray pointer's or Dot's Mode
- **THEN** it offers Hands and Controllers, each only while Input has it, and reads None, Hands, Controllers or 2 selected
- **AND** an input Input hides keeps its stored choice

#### Scenario: No ray is drawn
- **WHEN** Ray pointer's Mode is None
- **THEN** no ray is drawn and its colour circle stays visible but disabled

#### Scenario: Turn Dot off
- **WHEN** Dot's Mode is None
- **THEN** no hit dot is drawn and the style item, colour circle and Scale stay visible but disabled

#### Scenario: Hand ray tooltip
- **WHEN** a person points at Ray pointer's Mode
- **THEN** its tooltip says which inputs draw a ray to point at controls out of reach, and that None draws no ray

#### Scenario: Only Controllers on with models Off
- **WHEN** Controllers is on, Hands is off, the Controller switch is off and Ray pointer's Mode is None
- **THEN** Pointer shows the Controller switch, Ray pointer and Dot, and the controller's dot shows where it points while Dot's Mode has Controllers

#### Scenario: Choose the dot style
- **WHEN** a person clicks the round style item
- **THEN** a menu offers Dot, Ring and Ring with dot, each with its picture, and the item then shows the chosen style in the dot's colour

#### Scenario: Only Hands on
- **WHEN** Hands is on and Controllers is off
- **THEN** Pointer shows Ray pointer and Dot, each Mode offering only Hands, and no Controller switch

#### Scenario: Neither on
- **WHEN** Hands and Controllers are both off
- **THEN** there is no Pointer tab

### Requirement: The pointer starts as today's look

Without a saved choice, the Controller switch SHALL be on and Ray pointer's Mode SHALL hold Controllers but not Hands. Dot's Mode SHALL hold Controllers, and Hands only while the hand ray is on. The ray colour SHALL be #ffffff, the dot style filled, Scale 1 and the dot colour #7cc4ff.

#### Scenario: A new Headset app
- **WHEN** a Headset app has no saved pointer values
- **THEN** the Pointer tab shows those values and the page draws them

### Requirement: The pointer look is a Run value

The Run value `headset.pointer` SHALL hold `rayColor` (#rrggbb), `rayDot` (boolean), the optional booleans `handDot` and `controllerDot`, `dotStyle` (`dot`, `ring` or `ring-dot`), `dotScale` (1 to 5 in steps of 0.1, where 1 is a 5 mm dot) and `dotColor` (#rrggbb). The manifest and portable Run values SHALL refuse any other value. Build and Publish SHALL stamp the look into the page, which SHALL use today's look for any missing field.

#### Scenario: Saved look is published
- **WHEN** a Headset app with a saved pointer look is published or built
- **THEN** its page carries that look

#### Scenario: Invalid look
- **WHEN** a manifest or portable Run value has an unknown dot style, a bad colour, a scale outside 1 to 5, or a `handDot` or `controllerDot` that is not a boolean
- **THEN** it is refused with the field named

#### Scenario: Dot on one input
- **WHEN** a person chooses only Controllers in Dot's Mode
- **THEN** the panel saves `rayDot: true`, `controllerDot: true` and `handDot: false`

### Requirement: The preview shows the real ray, dot and model

The Pointer tab SHALL show the illustrated app panel, hand, controller, rays and dots on a transparent canvas: the full controller with the Controller switch on, a beam for each input in Ray pointer's Mode, and a dot for each input in Dot's Mode, the hand's dot with or without its beam. It SHALL follow the colours, dot style and scale as the slider moves. Pressing the preview SHALL show the controller trigger press and releasing it SHALL restore it.

#### Scenario: Change Controller models
- **WHEN** a person turns the Controller switch off while Controllers is in Ray pointer's Mode
- **THEN** the preview draws the controller's beam without the controller body, without reloading

#### Scenario: Preview follows a choice
- **WHEN** a person changes either Mode, the style or a colour, or drags the Scale slider
- **THEN** the preview redraws without reloading

#### Scenario: Hand dot without its ray
- **WHEN** Dot's Mode has Hands and Ray pointer's Mode does not
- **THEN** the preview draws the hand's dot on the control it points at, with no hand beam

#### Scenario: Hand and controller at one scale
- **WHEN** the preview draws a hand and a realistic controller
- **THEN** the hand is drawn at the controller's real-world scale, a little shorter than the controller, its palm as wide as the controller's head and its middle level with the controller's, with its ray leaving the fingertips

### Requirement: A Headset Run takes Pointer changes live

While a Headset Run plays, the Controller switch, both Modes and every pointer look field SHALL stay editable and SHALL change that run only. The panel SHALL not save them, and Stop SHALL discard them. The running page SHALL apply a change within about a second.

#### Scenario: Change during a run
- **WHEN** a person changes the dot style while a Headset Run plays
- **THEN** the running page draws the new style and the saved Run values are unchanged

#### Scenario: Controller ray during a run
- **WHEN** a person removes Controllers from Ray pointer's Mode with the Controller switch on while a Headset Run plays
- **THEN** the running page hides the controller's beam and keeps its model

#### Scenario: Run ends
- **WHEN** the run stops
- **THEN** the next run starts from the saved values

### Requirement: Pointer saves preserve other controls

While saving a Pointer choice, the panel SHALL disable the edited control without replacing or disabling unrelated controls that remain applicable. The edited control SHALL become available again when the save settles.

#### Scenario: A dot colour save is pending
- **WHEN** a person chooses a new dot colour and its save has not completed
- **THEN** Dot's colour circle is disabled and Ray pointer's colour circle remains enabled with its current colour

### Requirement: Saved pointer choices keep their meaning

`controllerModels` `realistic` SHALL read as Controller on with Controllers in Ray pointer's Mode, `simple` as Controller off with Controllers, and `off` as Controller off without Controllers; `headset.handRay` as Hands in Ray pointer's Mode. Controller on without a ray SHALL store `realistic` with `headset.controllerRay: false`, written only then. An unset `controllerDot` SHALL follow `rayDot`; an unset `handDot` SHALL follow `rayDot` and the hand ray.

#### Scenario: Saved Simple ray
- **WHEN** an app saved with Controller models Simple ray opens
- **THEN** Pointer shows the Controller switch off with Controllers in Ray pointer's Mode, and the page draws the beam without a model

#### Scenario: Controller without its ray
- **WHEN** a person turns Controller on and removes Controllers from Ray pointer's Mode
- **THEN** the panel saves `controllerModels` unset with `controllerRay: false`, and the page draws the model without a beam

#### Scenario: Saved Dot off
- **WHEN** an app saved with the ray Dot off opens
- **THEN** Dot's Mode reads None, and no dot is drawn, even for a controller without a ray

#### Scenario: Saved hand ray with Dot on
- **WHEN** an app saved with Hand ray on and the ray Dot on opens
- **THEN** Ray pointer's and Dot's Modes both include Hands
