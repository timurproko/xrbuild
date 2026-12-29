## ADDED Requirements

### Requirement: Headset Render tab shows a live preview

A Headset app's Render tab SHALL show Anti-aliasing, Render scale and Foveation in a first column and a live preview in a second column, or in one column with the preview under Foveation when the card is narrower than 560 px. The preview SHALL follow each choice before it is saved and SHALL show Foveation 0 while pressed.

#### Scenario: A choice before it is saved
- **WHEN** the user drags the Foveation slider, types a value, uses the arrows or picks a Render scale
- **THEN** the preview redraws at once with that value, before anything is saved

#### Scenario: Press to compare
- **WHEN** the user presses and holds the preview
- **THEN** it shows Foveation 0 until release

#### Scenario: The headset browser cannot change foveation
- **WHEN** the Foveation field is disabled because the headset browser cannot change foveation
- **THEN** the preview stays drawn with the Render scale outline, draws no coarser edges, ignores presses and shows its own tooltip

#### Scenario: Other apps
- **WHEN** the app is not a Headset app
- **THEN** its Render tab has no preview

### Requirement: The preview draws Foveation's edges and Render scale's frame

The preview SHALL draw one eye of a plain room filling its box. Foveation SHALL coarsen tiles toward the edges and leave the centre at full detail, and Render scale SHALL NOT change the picture's detail but SHALL move a dashed outline that marks its frame.

#### Scenario: Foveation coarsens the edges
- **WHEN** the user moves Foveation from 0 to 1
- **THEN** a tile at the edge of the preview is drawn coarser and the centre does not change

#### Scenario: Share of full detail
- **WHEN** a 432 by 208 view is drawn at Foveation 0, 0.3, 0.5 and 1
- **THEN** 100, 86, 64 and 19% of it is at full detail

#### Scenario: Render scale moves the outline
- **WHEN** the user picks Render scale 50%
- **THEN** the dashed outline moves in to a quarter of the width on each side and the centre of the picture does not change

#### Scenario: Render scale above 100%
- **WHEN** the user picks Render scale 200%
- **THEN** the eye shrinks to half its size inside a box-filling dashed frame with a faint accent band between them
