## ADDED Requirements

### Requirement: An open page shows that its panel stopped

When an open page's panel stops answering and no restart or preparation is under way, the page SHALL show a Session closed dialog with an icon, the panel address, how to continue, Close and Reload, and no spinner. While closed the status bar SHALL offer no maintenance action, and the page SHALL reload by itself when the panel answers again.

#### Scenario: Panel process ends while a page is open
- **WHEN** a page is open and its panel's server stops, and no preparation answers on that address
- **THEN** within a few seconds the page shows Session closed with the panel address and Reload, and the status bar shows no Restart, Rebuild or Update

#### Scenario: Closed dialog dismissed
- **WHEN** the person closes the Session closed dialog
- **THEN** the page stays readable and the status bar shows a Session closed item that opens the dialog again

#### Scenario: Panel comes back
- **WHEN** the panel answers again on the same address after Session closed was shown
- **THEN** the page reloads from it by itself

#### Scenario: Brief interruption
- **WHEN** one status read fails but the panel answers the confirming read
- **THEN** no Session closed dialog shows

#### Scenario: Restart with no panel
- **WHEN** the person clicks Restart and neither the panel nor a preparation answers
- **THEN** the page shows Session closed instead of Restart failed with a network error
