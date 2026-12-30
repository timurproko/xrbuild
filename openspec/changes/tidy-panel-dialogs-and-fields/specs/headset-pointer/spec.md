## MODIFIED Requirements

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
