## ADDED Requirements

### Requirement: Overlay toolbar under a mouse that spans the panel

On a 3D display whose mouse spans the whole panel, the overlay toolbar SHALL take mouse input where both eyes show it, and the cursor SHALL be drawn above the toolbar in both eyes at screen depth while the mouse is over it. Each eye SHALL show the toolbar's current state, including open lists, values, hover and focus.

#### Scenario: Click where both eyes show a control
- **GIVEN** the overlay is shown in 3D on a display whose mouse spans the panel
- **WHEN** a person clicks where both eyes show the Size control
- **THEN** its list opens at the same place in both eyes and a chosen size applies

#### Scenario: Cursor over the toolbar
- **GIVEN** the overlay is shown in 3D on a display whose mouse spans the panel
- **WHEN** the mouse moves onto the toolbar
- **THEN** the cursor is drawn above the toolbar at the mouse's place in each eye, and the scene cursor returns once the mouse leaves the toolbar
