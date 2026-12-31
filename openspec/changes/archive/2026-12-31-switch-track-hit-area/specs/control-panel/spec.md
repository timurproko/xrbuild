## RENAMED Requirements

- FROM: `### Requirement: Debug Overlay switch answers only its pill`
- TO: `### Requirement: A switch answers only its track`

## MODIFIED Requirements

### Requirement: A switch answers only its track

Every switch SHALL toggle, show its hover border and show the pointer cursor only while the pointer is on its track. Its words (On, Off or a mode such as Perspective), its setting's name and the empty space beside it SHALL neither toggle it nor highlight it, and SHALL keep the default cursor. The switch SHALL keep its geometry, its accessible name, keyboard toggling, its focus indicator, its disabled state and its tooltip.

#### Scenario: Pointer outside the pill
- **WHEN** the person hovers or clicks the Overlay title or the empty row beside the switch
- **THEN** the switch keeps its state and its resting border

#### Scenario: Pointer on a switch's words or row
- **WHEN** the person hovers or clicks the empty space beside a switch, its On, Off or mode word, or its setting's name in Runtime, the App card or a library's settings
- **THEN** the switch keeps its state and its resting border, and the pointer keeps the default cursor

#### Scenario: Pointer or keyboard on the switch
- **WHEN** the person clicks the switch or focuses it and presses Space
- **THEN** it toggles as before, keeps its accessible name and shows its focus indicator only for keyboard use

#### Scenario: Tooltip on the switch alone
- **WHEN** the person rests the pointer on Fullscreen's switch, then on the empty space beside it
- **THEN** its tooltip shows on the switch and not beside it

#### Scenario: Disabled switch
- **WHEN** the Debug Overlay switch is disabled because no preset is chosen and the person hovers or clicks its track
- **THEN** it shows no hover border, keeps the default cursor and its state, and its tooltip still asks for a preset
