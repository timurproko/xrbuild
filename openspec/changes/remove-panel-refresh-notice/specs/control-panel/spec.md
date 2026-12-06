## MODIFIED Requirements

### Requirement: Development panel reloads its browser assets

In developer mode only, the panel SHALL watch its own browser assets and retain the shared asset-change signal. A changed loaded stylesheet SHALL replace the loaded one without a page reload once the replacement has loaded. Other changed assets SHALL NOT show a notice or reload the page automatically, regardless of active jobs, dialogs or unsaved input. An ordinary launch SHALL NOT watch files.

#### Scenario: Stylesheet saved in the development panel
- **WHEN** a panel stylesheet is saved while the development panel is open with a partly filled form
- **THEN** the new styles apply without a page reload and the form keeps its input

#### Scenario: Replacement stylesheet fails to load
- **WHEN** a changed stylesheet cannot be loaded
- **THEN** the page keeps the stylesheet it had

#### Scenario: Script saved while idle
- **WHEN** a panel script is saved while no job is active, no dialog is open and no form holds unsaved input
- **THEN** the panel neither shows a refresh notice nor reloads the page automatically

#### Scenario: Script saved while a job runs
- **WHEN** a panel script is saved while a job is active
- **THEN** the panel neither shows a refresh notice nor reloads the page automatically

#### Scenario: Page or data saved with unsaved input or a dialog
- **WHEN** a panel page, script or data asset is saved with unsaved input or an open dialog
- **THEN** no change notice or automatic page reload occurs and the input or dialog remains intact

#### Scenario: Change detection stays shared
- **WHEN** a panel browser asset changes in developer mode
- **THEN** existing stream listeners still receive the asset-change signal, which the reload client uses only to swap loaded stylesheets

#### Scenario: Ordinary launch
- **WHEN** the panel starts without developer mode and a panel asset changes on disk
- **THEN** no watcher exists and the open page is not changed or notified
