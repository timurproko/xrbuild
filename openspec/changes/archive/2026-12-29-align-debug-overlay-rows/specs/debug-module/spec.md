## MODIFIED Requirements

### Requirement: The overlay shows the app's preset as a read-only docked sheet

The overlay SHALL show the cards of the app's resolved preset in board order, docked at the preset's position with its opacity and size. Every row SHALL align to the eye's left, center or right according to horizontal Position without changing card widths. The overlay SHALL NOT intercept pointer or hand input, and SHALL watch debug topics only while visible.

#### Scenario: Same cards as the board
- **WHEN** a preset lists frame then cameras and the overlay is shown
- **THEN** the overlay shows the frame card then the cameras card with live values

#### Scenario: Horizontal alignment of a partially filled row
- **WHEN** a person chooses Left, Center or Right in Position and an overlay row contains fewer blocks than the eye can fit
- **THEN** the occupied row sits at the matching edge or center, including when it holds just one card, and the cards retain their widths and board order

#### Scenario: Input passes through
- **WHEN** the overlay is visible and a hand or pointer acts on a control beneath a card
- **THEN** the app's control responds as if the overlay were hidden

#### Scenario: Hidden overlay costs nothing
- **WHEN** the overlay has never been shown, or is hidden and no other client watches
- **THEN** the card library is not loaded or no debug data is sent

#### Scenario: 3D display
- **WHEN** the overlay is shown while the display is in 3D
- **THEN** both eyes see the sheet at the same screen position, and switching to 2D shows one sheet
