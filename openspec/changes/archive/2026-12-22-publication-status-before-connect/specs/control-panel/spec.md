## ADDED Requirements

### Requirement: Publication statuses announced before an Apps page connects

An Apps page SHALL show a publication status that changed after its project list was read, even when the panel announced the change before the page opened its event stream. When the page connects, the panel SHALL announce such a change to it once, and the page SHALL read the project list again. A page whose statuses did not change in between SHALL connect without an extra project list read.

#### Scenario: A status refresh ends before the page connects

- **GIVEN** an Apps page's project list read answered a cached status and started its refresh
- **WHEN** the refresh reads a different status and announces it before the page has opened its event stream
- **THEN** the page shows the refreshed status once its event stream connects, without a reload

#### Scenario: Nothing changed before the page connects

- **GIVEN** no publication status changed between an Apps page's project list read and its event stream connecting
- **WHEN** the page connects
- **THEN** the panel announces no publication status change to it and the page does not read the project list again
