## RENAMED Requirements

- FROM: `### Requirement: The preview draws Foveation's edges and Render scale's frame`
- TO: `### Requirement: The preview draws Foveation's edges and Render scale pixels`

## MODIFIED Requirements

### Requirement: Headset Render tab shows a live preview

A Headset app's Render tab SHALL show Anti-aliasing, Render scale and Foveation in a first column and a live 16:9 preview in a second column, or in one column with the preview under Foveation when the card is narrower than 560 px. The preview SHALL follow each choice before it is saved and SHALL show Foveation 0 while pressed.

#### Scenario: A choice before it is saved
- **WHEN** the user drags the Foveation slider, types a value, uses the arrows or picks Anti-aliasing or Render scale
- **THEN** the preview redraws at once with that value, before anything is saved

#### Scenario: Press to compare
- **WHEN** the user presses and holds the preview
- **THEN** it shows Foveation 0 until release

#### Scenario: The headset browser cannot change foveation
- **WHEN** the Foveation field is disabled because the headset browser cannot change foveation
- **THEN** the preview shows the pixel inset, draws no coarser edges, ignores presses and shows its own tooltip

#### Scenario: Other apps
- **WHEN** the app is not a Headset app
- **THEN** its Render tab has no preview

#### Scenario: Foveation hint
- **WHEN** the user reads the Foveation hint
- **THEN** it explains that reducing detail at the far edges saves GPU time, gives the 0 and 1 extremes, identifies fine detail and text near edges as the most visible places, and says changes apply to the running app at once

### Requirement: The preview draws Foveation's edges and Render scale pixels

The preview SHALL draw one eye of a flat plain room, with no UI Kit panel or input devices. Render scale SHALL NOT move or resize the view; it SHALL change the pixel inset and the detail of Foveation tiles. The centre SHALL stay at full detail.

#### Scenario: Foveation coarsens the edges
- **WHEN** the user moves Foveation from 0 to 1
- **THEN** a tile at the edge of the preview is drawn coarser and the centre does not change

#### Scenario: Share of full detail
- **WHEN** a 432 by 243 view is drawn at 100% Render scale and Foveation 0, 0.3, 0.5 and 1
- **THEN** 100, 84, 62 and 19% of its tiles are at full detail

#### Scenario: Render scale moves the outline
- **WHEN** the user picks Render scale 50%
- **THEN** the scene remains fixed and the inset shows six pixels across the violet ball's edge, labelled 0.25× pixels

#### Scenario: Render scale above 100%
- **WHEN** the user picks Render scale 200%
- **THEN** the scene remains fixed, the inset shows 24 pixels across the edge labelled 4× pixels, and Foveation tiles are half as wide as at 100%

#### Scenario: Anti-aliasing in the inset
- **WHEN** Anti-aliasing is Auto or On
- **THEN** the inset uses four samples per pixel; Off uses one

#### Scenario: Coarse tile boundaries
- **WHEN** Foveation draws a coarse tile
- **THEN** it clears the tile first and aligns its edges to whole device pixels
