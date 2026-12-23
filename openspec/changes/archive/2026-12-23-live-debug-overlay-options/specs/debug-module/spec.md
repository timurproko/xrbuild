## ADDED Requirements

### Requirement: Overlay options reach a running app at once

While a managed app runs, a change to the shared Overlay options (Position, Bar position, Size, Opacity) SHALL reach it without a restart, and a shown overlay SHALL redraw in place with the same cards. A panel change SHALL replace the in-app toolbar's choice only for the options it changed. Packages SHALL keep the options they were built with.

#### Scenario: Bar position changed while the overlay shows
- **WHEN** an app runs with its overlay shown and Bar position is set to Bottom on the Debug page
- **THEN** the app's toolbar moves to the bottom edge without a restart and the overlay keeps its cards

#### Scenario: Toolbar choices the panel did not change
- **WHEN** a person picks Large in the running overlay's toolbar and then changes Opacity on the Debug page
- **THEN** the overlay takes the new Opacity and stays Large

### Requirement: A new overlay shortcut reaches a running app at once

While a managed app runs, a new overlay shortcut SHALL show and hide the overlay from then on, and the previous one SHALL no longer do so. The panel SHALL send a new shortcut to the running host only when the host reports that it takes one; a host that does not SHALL keep its shortcut until its next start.

#### Scenario: New shortcut
- **WHEN** an app runs and the shortcut is changed from Ctrl+D to Ctrl+G
- **THEN** Ctrl+G shows and hides the overlay and Ctrl+D no longer does

#### Scenario: Host that does not take a shortcut while running
- **WHEN** the running host's status does not report its shortcut and the shortcut is changed
- **THEN** the panel sends the host nothing and the host keeps its shortcut until its next start

### Requirement: The Runtime card's Debug tab opens the Overlay settings

The Runtime card's Debug tab SHALL show a gear, in the same place and style as the Hands tab's, that opens a dialog built like the Hands dialog. The dialog SHALL hold only the Overlay settings: Position, Bar position, Size, Opacity and Shortcut. It SHALL NOT show widgets or presets. Its changes SHALL save as the Debug page's Overlay tab saves them and SHALL reach a running app at once.

#### Scenario: Dialog opened
- **WHEN** a person selects the Debug tab and clicks its gear
- **THEN** a Debug dialog titled Overlay shows Position, Bar position, Size, Opacity and Shortcut, and no widget or preset

#### Scenario: Change made in the dialog while the app runs
- **WHEN** the app runs with its overlay shown and Bar position is set to Bottom in the dialog
- **THEN** the app's toolbar moves to the bottom edge without a restart
