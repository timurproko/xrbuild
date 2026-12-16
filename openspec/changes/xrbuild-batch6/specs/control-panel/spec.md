## MODIFIED Requirements

### Requirement: The project list has one even gap

The project sidebar SHALL keep one gap, the card's inline inset, from the tab line to the first item, on both sides of the cards and below the last item, identically in the Active and Archive tabs. Where New project is present, it SHALL keep its existing styling and spacing in a footer below the scrollable list.

#### Scenario: Active and Archive match

- **WHEN** the user switches between Active and Archive
- **THEN** the space above the first item, beside the cards and below the last card or New project is the same in both

#### Scenario: Projects overflow the sidebar

- **WHEN** the project list is taller than the available space and New project is present
- **THEN** New project stays visible at the bottom of the card while the list scrolls, with a subtle separator or fade when list content continues below its visible area
- **AND** the final project can be fully scrolled into view above New project, and the action follows the list controls in keyboard order

#### Scenario: The window is too short for a full project row and the footer

- **WHEN** the window is too short to fit the normal sidebar layout
- **THEN** the page can scroll the sidebar into view instead of shrinking its list below one full project row, and New project remains in the card footer

## ADDED Requirements

### Requirement: Interrupted panel requests distinguish restart from disconnection

The control panel SHALL suppress generic errors for lost network responses and explicit restart refusals during an announced restart. Unexpected network loss SHALL display a clear reconnecting notice instead of raw browser fetch errors; the notice SHALL clear after the connection returns or an expected restart takes over. Failed writes SHALL NOT be replayed automatically.

#### Scenario: An Update restart interrupts an in-flight read

- **GIVEN** Update announced that the panel is restarting to apply changes
- **WHEN** an in-flight panel API request fails with no HTTP response while the server is unavailable
- **THEN** the restart notice remains the only connectivity feedback and the page reloads when the replacement panel is ready

#### Scenario: An API request loses its connection outside a restart

- **WHEN** a panel API request loses its network connection without an expected restart
- **THEN** the panel shows that it cannot be reached and is reconnecting, without a generic error modal or raw browser error
- **AND** the notice clears when the panel answers again
