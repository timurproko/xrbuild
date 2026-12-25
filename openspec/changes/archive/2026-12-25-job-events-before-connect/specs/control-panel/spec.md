## ADDED Requirements

### Requirement: Job events sent before a page connects

A panel page SHALL show each job's lines, stage and state as they stand, even when the job wrote a line, changed stage or ended after the page's jobs read and before its event stream opened or reopened. When the page connects, the panel SHALL send it each job that changed since that read, whole with every line it holds. A page whose jobs did not change in between SHALL get no extra job event.

#### Scenario: A job writes before the page's stream opens

- **GIVEN** an Apps page has read its jobs while a package build runs and shows it in the package dialog
- **WHEN** the build writes a line and enters a new pipeline stage before the page has opened its event stream
- **THEN** once the stream connects the dialog shows the new stage and its log the line, without a reload

#### Scenario: A job ends while the stream reconnects

- **GIVEN** an Apps page's event stream dropped while a package build runs
- **WHEN** the build fails before the page's reconnection reaches the panel
- **THEN** once the stream reconnects the dialog shows the failure and its log the failure's line

#### Scenario: Nothing changed before the page connects

- **GIVEN** no job changed or wrote a line since a page's jobs read
- **WHEN** the page opens its event stream naming that read
- **THEN** the panel sends it no job event on connect

#### Scenario: A page's stream connects before its jobs read answers

- **GIVEN** a package build runs and has written lines
- **WHEN** a page opens its event stream before its jobs read has answered, naming no read
- **THEN** the panel sends it every job on connect, each with the lines the jobs read lists
