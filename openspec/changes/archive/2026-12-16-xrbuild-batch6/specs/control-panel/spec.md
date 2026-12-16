## ADDED Requirements

### Requirement: The Apps creation action stays reachable beside long project lists

Where New project is present, the Apps sidebar SHALL keep its existing styling, spacing and keyboard order. It SHALL pin the action in a footer only if its tallest project row and sticky heading can fit together in the remaining scrollport. Otherwise, the action SHALL stay at the end of the uncapped sidebar and the page SHALL scroll the entire list.

#### Scenario: Projects overflow the sidebar

- **WHEN** the project list overflows but its tallest row and sticky heading can fit together above New project
- **THEN** New project stays visible at the bottom of the card while the list scrolls, with a subtle separator or fade when list content continues below its visible area
- **AND** the final project can be fully scrolled into view above New project, and the action follows the list controls in keyboard order

#### Scenario: Pinning would obscure a full project row

- **WHEN** the tallest project row and sticky heading cannot fit together above a pinned New project action
- **THEN** the page scrolls to reveal the full rows and New project at the end of the sidebar without a nested height cap
- **AND** a focused New project button stays visible and focused when it moves into the list, and the action pins again when the measured space is sufficient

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

### Requirement: Browser Dev opens with accepted App settings

The Browser Dev wrapper SHALL carry the nested dev target outside its HTTP request line. It SHALL validate the loopback target before loading it, retain its existing message scope, and forward the full accepted launch settings unchanged.

#### Scenario: An accepted Unicode payload is large when URL-encoded

- **GIVEN** an app saved valid Unicode text settings near the settings payload limit
- **WHEN** the person starts Browser Dev
- **THEN** the panel serves the preview wrapper and the dev app loads with the exact saved values

### Requirement: The Apps Hands preset chip follows the tracker

The Apps Hands preset chip SHALL reflect tracker status from the selected app's matching run and preset. It SHALL show green Running only while current tracker status reports running with a positive frame rate, including during stop while frames still arrive. Existing preset and mesh diagnostics retain precedence.

#### Scenario: An app starts and later stops its tracker

- **WHEN** live tracker reports progress from starting to running with frames, and the person then stops the app
- **THEN** the chip updates without reload, shows Running while frames still arrive during stop, and returns to Ready when the tracker is off or the app is stopped

#### Scenario: An active tracker is not ready or fails

- **WHEN** the current tracker is still starting, waiting for frames, unavailable, needs setup or fails
- **THEN** the chip uses the corresponding starting or error state rather than a green Running chip

#### Scenario: A failed live mesh persists while the app stops

- **WHEN** the matching tracker is still reporting frames while the app is stopping and its live mesh still reports a failure
- **THEN** the preset chip stays Failed without granting access to the live Hands editor
