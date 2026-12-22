## ADDED Requirements

### Requirement: Overlay grows with the output's height

The overlay's toolbar and widgets SHALL draw at their Size choice times the output's height in window pixels over 1080, and at least at their Size choice, in 2D and in each 3D eye, so a 4K output shows the overlay at twice its 1080p size with the same cards per row. The toolbar SHALL keep taking the mouse, and the cursor SHALL keep being drawn above the overlay, at every size.

#### Scenario: 4K output
- **GIVEN** an app runs on an output 2160 pixels high with the overlay at Medium
- **WHEN** the overlay is shown
- **THEN** its toolbar and widget cards are twice the size they are on a 1080-pixel output, and the same cards share each row

#### Scenario: Size on a 4K output
- **GIVEN** the overlay is shown on an output 2160 pixels high
- **WHEN** a person chooses Large in its toolbar
- **THEN** the toolbar is 2.5 times its Medium size on a 1080-pixel output

#### Scenario: Woven 4K display
- **GIVEN** the overlay is shown in 3D on a 4K display whose mouse spans the panel
- **WHEN** a person clicks where both eyes show Size and chooses Small, then moves the mouse over a widget card
- **THEN** the choice applies in both eyes, and the cursor is drawn above the card at the mouse's place in each eye

#### Scenario: Lower output
- **GIVEN** an app runs in a window lower than 1080 pixels
- **WHEN** the overlay is shown
- **THEN** it draws at its 1080-pixel size
