## ADDED Requirements

### Requirement: Cursor above the overlay's widgets

While the overlay is shown, where a widget card, the toolbar or an open toolbar list covers the app's drawn cursor, the cursor SHALL be drawn above the overlay at the mouse's place in each eye, at screen depth, in 2D and 3D, and the scene cursor SHALL hide there. Widgets SHALL keep passing pointer input through to the app.

#### Scenario: Cursor over a widget card
- **GIVEN** the overlay is shown in 2D with a drawn cursor style, in side-by-side 3D, or in 3D on a display whose mouse spans the panel
- **WHEN** the mouse moves onto a widget card, or its arrow comes to lie over one
- **THEN** the cursor is drawn above the card at the mouse's place in each eye, and the scene draws the cursor again once it leaves the cards

#### Scenario: Click over a widget card
- **GIVEN** the overlay is shown and the cursor is drawn above a widget card
- **WHEN** a person clicks there
- **THEN** the app receives the click as if the overlay were hidden

#### Scenario: Resting cursor
- **GIVEN** the cursor is drawn above a widget card
- **WHEN** the scene cursor hides, for example after the mouse rests
- **THEN** the cursor above the card hides too
