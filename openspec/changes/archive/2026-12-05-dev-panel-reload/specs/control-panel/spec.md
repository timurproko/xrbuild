## ADDED Requirements

### Requirement: Development panel reloads its browser assets

In developer mode only, the panel SHALL watch its own browser assets. A changed stylesheet SHALL replace the loaded one without a page reload once the replacement has loaded. A changed page or script SHALL show a refresh notice, and the page SHALL refresh by itself only when no job is active, no dialog is open and no form holds unsaved input. An ordinary launch SHALL NOT watch files.

#### Scenario: Stylesheet saved in the development panel
- **WHEN** a panel stylesheet is saved while the development panel is open with a partly filled form
- **THEN** the new styles apply without a page reload and the form keeps its input

#### Scenario: Replacement stylesheet fails to load
- **WHEN** a changed stylesheet cannot be loaded
- **THEN** the page keeps the stylesheet it had

#### Scenario: Script saved while idle
- **WHEN** a panel script is saved while no job is active, no dialog is open and no form holds unsaved input
- **THEN** the page refreshes by itself

#### Scenario: Script saved while a job runs
- **WHEN** a panel script is saved while a job is active
- **THEN** the panel shows a refresh notice and does not reload until the person chooses Refresh

#### Scenario: Ordinary launch
- **WHEN** the panel starts without developer mode and a panel asset changes on disk
- **THEN** no watcher exists and the open page is not changed or notified
