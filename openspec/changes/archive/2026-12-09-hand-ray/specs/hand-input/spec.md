## ADDED Requirements

### Requirement: Tracked hands point at far controls when the hand ray is on

When a headset app turns the hand ray on, the runtime SHALL make each tracked WebXR hand with a target ray pose a ray
pointer of source `hand-ray`: its ray hovers controls, a pinch presses and drags Buttons, Switches, Segmented, Slider
and Dial handles, and opening the pinch releases. With the hand ray off, hands SHALL have no ray pointer.

#### Scenario: Off by default
- **WHEN** a headset app that does not turn the hand ray on runs a session with tracked hands
- **THEN** no hand ray pointer exists and hands reach controls only by direct poke, pinch and grab

#### Scenario: Pinch clicks a far Button
- **WHEN** the hand ray is on and a hand's ray points at a Button out of reach and the hand pinches and opens
- **THEN** the Button emits `click` with source `hand-ray`

#### Scenario: Pinch drags a far Slider
- **WHEN** the hand ray is on and a hand pinches with its ray on a Slider handle and moves the ray along the track
- **THEN** the Slider follows the ray and stops when the pinch opens

#### Scenario: A lost hand ends its hold
- **WHEN** a hand whose ray holds a target stops being tracked or is replaced by a controller
- **THEN** the hold ends with reason `lost` and its ray and cursor disappear

#### Scenario: Grab targets stay direct
- **WHEN** a hand pinches with its ray on a grab or volume target
- **THEN** the ray does not take it

### Requirement: Direct touch takes precedence over the hand ray

A hand's ray SHALL be off while its index fingertip or pinch point is within 0.10 m of an enabled control, or while
the hand hovers or holds one directly, and SHALL return only after 0.15 s beyond 0.13 m. Only a pinch that starts with
the ray on SHALL press through it; a hold so taken SHALL last until the pinch opens.

#### Scenario: Finger near a control
- **WHEN** the hand ray is on and the index fingertip comes within 0.10 m of a Button and pokes it
- **THEN** the hand's ray and cursor are hidden, the Button clicks with a hand source, and no `hand-ray` event occurs

#### Scenario: Hysteresis at the edge
- **WHEN** a hand whose ray was switched off by nearness moves to 0.12 m from the nearest control
- **THEN** the ray stays off, and it returns once the hand has stayed beyond 0.13 m for 0.15 s

#### Scenario: Pinch begun near does not press through the ray
- **WHEN** a hand pinches with its ray off near a control and moves away beyond 0.13 m while still pinching
- **THEN** the ray returns without pressing anything until a new pinch starts

#### Scenario: A ray drag survives coming near
- **WHEN** a hand drags a Slider with its ray and moves within 0.10 m of another control while still pinching
- **THEN** the drag continues and the hand takes no other control directly until the pinch opens

### Requirement: A pointing hand shows a ray and a hit cursor

While a hand's ray is on, the runtime SHALL draw the same simple line and hit cursor as for a controller, ending at
the hit point or at the fixed length. A hand ray that is off, lost or untracked SHALL show neither.

#### Scenario: Ray ends on the hit
- **WHEN** a pointing hand's ray meets a Button
- **THEN** its line ends at the hit point and its cursor shows there

#### Scenario: Suppressed ray is hidden
- **WHEN** a hand's ray is switched off because the hand is near a control
- **THEN** its line and cursor are hidden
