## ADDED Requirements

### Requirement: Default hand filter keeps the skeleton's shape

The default hand filter SHALL smooth and predict the palm as one rigid frame and every joint relative to that frame, so the displayed skeleton does not change shape between frames more than the tracked hand does because of filtering. It SHALL NOT add lag at speed or change pinch and grab timing, and a fingertip held still while the palm moves SHALL stay still.

#### Scenario: Fast wrist movement
- **WHEN** the rig recording is replayed with the default filter and its wrist moves at 0.25 to 0.4 m/s
- **THEN** the 95th percentile of per-frame skeleton shape change is below 0.9 times the previous per-coordinate default's and within 1.3 times the unfiltered stream's

#### Scenario: Lag at speed
- **WHEN** the same replay is measured at wrist speeds above 0.25 m/s
- **THEN** the displayed wrist and index tip trail the recorded ones by no more than 1 mm more than the previous per-coordinate default

#### Scenario: Gestures
- **WHEN** the rig recording is replayed with the previous and the new default
- **THEN** every pinch and grab start and end happens on the same frame
