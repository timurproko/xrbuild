# Control-panel spec delta

## MODIFIED Requirements

### Requirement: Capitalised status captions

Every label SHALL start with a capital letter and continue in lowercase unless a name. Values such as ids, file names, units and addresses keep their spelling. Rebuild and Update in the status bar, the manual Restart action in More and every run status SHALL use capitalised captions, and each state SHALL read one word and tone from the design system's status list.

#### Scenario: Outdated panel
- **WHEN** the panel's server code changed after it started
- **THEN** More offers Restart, and no Restart badge appears in the status bar

#### Scenario: A job's state
- **WHEN** Jobs shows a queued, running, done, failed or cancelled job
- **THEN** its pill reads Queued, Running, Done, Failed or Cancelled, and Running is green

## ADDED Requirements

### Requirement: One small opener

Every small opener with a chevron, such as Output, Report, Details and Advanced, SHALL be the shared Disclosure component: a capitalised word after one chevron, with the same size, colour and spacing.

#### Scenario: An opener
- **WHEN** a row offers Output, Report or Details
- **THEN** it draws the shared chevron and a capitalised word, closed pointing right and open pointing down
