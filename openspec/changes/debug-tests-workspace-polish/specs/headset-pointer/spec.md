## MODIFIED Requirements

### Requirement: Headset Run has a Pointer tab

Headset Run settings SHALL show Pointer when Hands or Controllers is on. At widths that fit two columns, Pointer SHALL place settings left and the preview right. Pointer SHALL show three groups in this order. Controller SHALL hold Controller models, labelled Style (Off, Simple ray, Realistic), while Controllers is on. Ray pointer SHALL carry Hand ray as a switch at the right of its heading while Hands is on, and one Color for every ray while a ray can be drawn: Hand ray is on, or a controller's Style is Simple ray or Realistic. Dot SHALL carry the ray Dot as a switch at the right of its heading, with Color, Style and Scale shown while Dot is on. The Hand ray switch's tooltip SHALL say that it turns on the hands' ray only. Stored setting keys and defaults SHALL stay as they were. Display SHALL keep Input.

#### Scenario: Controllers and Hands on
- **WHEN** Hands and Controllers are on
- **THEN** Pointer shows Controller with Style, Ray pointer with the Hand ray switch in its heading and Color, then Dot with its switch in its heading

#### Scenario: Turn Dot off
- **WHEN** Dot is off
- **THEN** Pointer hides the Dot group's Color, Style and Scale and removes the dots at ray endpoints

#### Scenario: No ray is drawn
- **WHEN** Hand ray is off and no controller draws a ray
- **THEN** Ray pointer shows no Color, and turning Hand ray on shows it again with the saved colour

#### Scenario: Only Controllers on with models Off
- **WHEN** Controllers is on, Hands is off and the controller's Style is Off
- **THEN** Pointer shows Controller and Dot, but no Ray pointer group, and Off's standalone cursor is unchanged

#### Scenario: Neither on
- **WHEN** Hands and Controllers are both off
- **THEN** there is no Pointer tab

### Requirement: The preview shows the real ray, dot and model

The Pointer tab SHALL show the illustrated app panel, hand, controller, rays and dot on a transparent canvas. The hand SHALL be drawn at the controller's real-world scale, never smaller than the controller, with its ray leaving the fingertips. It SHALL show a standalone controller cursor in Off, a ray without a controller body in Simple ray, and the full illustrated controller in Realistic. It SHALL show the hand's ray when Hand ray is on. It SHALL follow the selected colours, dot style and scale as the slider moves. Pressing the preview SHALL show the controller trigger press and releasing it SHALL restore it.

#### Scenario: Change Controller models
- **WHEN** a person chooses a different Style under Controller in Pointer
- **THEN** Pointer shows the corresponding illustration without reloading

#### Scenario: Preview follows a choice
- **WHEN** a person changes Hand ray, style or colour, or drags the Scale slider
- **THEN** the preview redraws without reloading

#### Scenario: Hand and controller at one scale
- **WHEN** the preview draws a hand and a realistic controller
- **THEN** the hand is at least about as tall as the controller

### Requirement: Pointer saves preserve other controls

While saving a Pointer choice or Controller models, the panel SHALL disable the edited field without replacing or disabling unrelated controls that remain applicable. The edited control SHALL become available again when the save settles.

#### Scenario: A dot colour save is pending
- **WHEN** a person chooses a new dot colour and its save has not completed
- **THEN** the Dot group's Color is disabled and the Ray pointer group's Color remains enabled with its current colour
