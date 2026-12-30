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
