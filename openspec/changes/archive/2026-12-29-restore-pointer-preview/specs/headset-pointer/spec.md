## MODIFIED Requirements

### Requirement: Headset Run has a Pointer tab

Headset Run settings SHALL show Pointer when Hands or Controllers is on. At widths that fit two columns, Pointer SHALL place settings left and the preview right. Sources SHALL contain Controller models (Off, Simple ray, Realistic) and Hand ray when each input applies. Ray pointer SHALL hold one Ray colour and Dot choice that applies to both rays, with Style, Dot colour and Scale shown while Dot is on. Display SHALL keep Input.

#### Scenario: Controllers and Hands on
- **WHEN** Hands and Controllers are on
- **THEN** Pointer shows Controller models and Hand ray in a two-column Sources grid, above the shared Ray pointer controls

#### Scenario: Turn Dot off
- **WHEN** Dot is off
- **THEN** Pointer hides Dot Style, Colour and Scale and removes the dots at ray endpoints

#### Scenario: Only Controllers on with models Off
- **WHEN** Controllers is on, Hands is off and Controller models is Off
- **THEN** Pointer shows Controller models and the shared appearance, but no Hand ray, and Off's standalone cursor is unchanged

#### Scenario: Neither on
- **WHEN** Hands and Controllers are both off
- **THEN** there is no Pointer tab

### Requirement: The preview shows the real ray, dot and model

The Pointer tab SHALL show the illustrated app panel, hand, controller, rays and dot on a transparent canvas. It SHALL show a standalone controller cursor in Off, a ray without a controller body in Simple ray, and the full illustrated controller in Realistic. It SHALL show the hand's ray when Hand ray is on. It SHALL follow the selected colours, dot style and scale as the slider moves. Pressing the preview SHALL show the controller trigger press and releasing it SHALL restore it.

#### Scenario: Change Controller models
- **WHEN** a person chooses a different Controller models mode in Pointer
- **THEN** Pointer shows the corresponding illustration without reloading

#### Scenario: Preview follows a choice
- **WHEN** a person changes Hand ray, style or colour, or drags the Scale slider
- **THEN** the preview redraws without reloading

## ADDED Requirements

### Requirement: Pointer saves preserve other controls

While saving a Pointer choice or Controller models, the panel SHALL disable the edited field without replacing or disabling unrelated controls that remain applicable. The edited control SHALL become available again when the save settles.

#### Scenario: A dot colour save is pending
- **WHEN** a person chooses a new dot colour and its save has not completed
- **THEN** the Dot Colour control is disabled and the existing Ray Colour control remains enabled with its current colour
