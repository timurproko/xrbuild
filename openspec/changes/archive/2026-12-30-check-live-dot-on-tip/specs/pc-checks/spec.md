## ADDED Requirements

### Requirement: Live Pointer checks the dot on the tip of each ray
Live Pointer SHALL ask, once for a hand ray and once for a controller ray, whether the dot is on the tip of the ray after the wearer points at a button and leans back about 30 cm, with the answers On the tip, Away from the tip, No dot and Could not tell. Each reading of the page's controller diagnostic SHALL give the dot's drawn distance from its ray's tip beside its distance from the aim.

#### Scenario: Asked for a hand ray and a controller ray
- **WHEN** the Live Pointer step runs
- **THEN** it asks whether the dot is on the tip right after it asks about the hands' rays, and again right after the wearer picks up the controllers and points at a button

#### Scenario: A dot drawn away from its ray's tip
- **WHEN** the page draws the dot more than 5 mm from its ray's tip
- **THEN** the log line for that answer gives the drawn distance in mm and marks it wrong, even when the dot's distance from the aim reads 0 mm

#### Scenario: A hand ray with the controllers put down
- **WHEN** no controller has a ray and a hand's ray is on
- **THEN** the controller diagnostic reads the dot of that hand's ray
