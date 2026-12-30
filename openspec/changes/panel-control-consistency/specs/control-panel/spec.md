## ADDED Requirements

### Requirement: Dropdown lists line up with an edge of their trigger

An open dropdown list SHALL line up with its trigger's left edge, or with its right edge where the left alignment would run past the card or panel around the trigger or the window. It SHALL NOT sit at an offset matching neither edge while either alignment fits. A dropdown that asks for end alignment SHALL try its right edge first. A list too wide for either alignment SHALL stay inside the window.

#### Scenario: A pill with room to its right

- **WHEN** the person opens a pill dropdown with room to its right inside its card
- **THEN** the list's left edge lines up with the pill's left edge

#### Scenario: Build's pill at the card's right edge

- **GIVEN** Build's Embedded pill sits at the right edge of the Build card on Desktop, Station or Headset
- **WHEN** the person opens it, in a wide or a narrow window
- **THEN** the list's right edge lines up with the pill's right edge and the list stays inside the card

### Requirement: Labeled rows share one height

A labeled field row SHALL take the same height whatever control it holds: segmented tabs in a labeled field SHALL be as tall as an input or dropdown. Controls beside the app card's Platform tabs, such as the package mode pill, SHALL stay centred on the tabs.

#### Scenario: Build and Publish with two rows

- **GIVEN** Build shows Platform and the package title and version, and Publish shows Publisher and App slug, then Live and Next version
- **WHEN** the person switches between Build and Publish on Desktop, Station or Headset
- **THEN** the Build and Publish buttons sit at the same place in the card
- **AND** the Embedded pill's centre lines up with the Platform tabs' centre

### Requirement: A waiting header run button is grey and inert

A header run button that cannot act, whether disabled or waiting while the panel reloads, SHALL show the same grey as the disabled Pause beside it, SHALL show no hover or press fill and SHALL keep the default cursor. A waiting button SHALL keep its tooltip with the reason. An enabled Play SHALL keep the interactive blue.

#### Scenario: Play while the panel reloads

- **GIVEN** the header shows Play, Pause and Ready, and the panel reloads
- **WHEN** the person points at or presses Play
- **THEN** Play stays the grey of the disabled Pause with no fill and the default cursor
- **AND** its tooltip reads Waiting for the panel to reload
- **AND** once the panel is back, Play is blue again
