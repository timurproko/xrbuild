## ADDED Requirements

### Requirement: Dropdown options stay on one line
Shared dropdown lists SHALL keep each option on one line and grow to the longest label with its check mark, up to the window width less its margins. The list SHALL stay inside the window. A label wider than the window SHALL end in an ellipsis. An option MAY show a small icon before its label, in the list and the closed button, without changing row height or spacing.

#### Scenario: Narrow window
- **WHEN** a person opens a dropdown in a 390px-wide window
- **THEN** each option's label occupies one line and the list lies within the window

#### Scenario: Option icons
- **WHEN** a dropdown's options carry icons
- **THEN** each icon appears before its label at a reserved size, so the list opens at once and labels do not shift when an icon loads

### Requirement: Folding sidebar list groups
A sidebar list section MAY fold. Its header SHALL then be a button with the shared collapse chevron at its end, aligned with the counts at the right of the rows, that hides or shows the section's items and reports its state to assistive technology.

#### Scenario: Fold by keyboard
- **WHEN** a person focuses a folding header and presses Enter or Space
- **THEN** the section's items hide or show and the chevron turns

### Requirement: Locked segmented choice and tab strip actions
A segmented choice MAY be locked; a locked choice SHALL disable all its buttons while the selected one keeps its full selected look. A tab strip MAY carry trailing actions, such as a more-actions menu, placed at its end in the shared card header action position.

#### Scenario: Locked selection
- **WHEN** a segmented choice is locked
- **THEN** no button can be pressed and the selected button is drawn at full strength

#### Scenario: Tab strip menu
- **WHEN** a tab strip carries a more-actions menu
- **THEN** the menu sits vertically centred with the tabs and inset from the card edge like other card header icons
