## MODIFIED Requirements

### Requirement: Hands input display label

The Apps Input dropdown SHALL display Hands for the existing hand-input option where Hand input runs on the app's platform. Its summary SHALL say Hands when Hands is the only choice and count several choices. Its stored value SHALL remain `hand`; existing app settings and provider resolution SHALL remain compatible.

#### Scenario: Existing app uses hand input
- **WHEN** an app whose settings include `hand` opens in Apps on a platform where Hand input runs
- **THEN** the dropdown option says Hands, the summary says Hands or counts it among several choices, and selecting it still saves `hand`

#### Scenario: Hand provider unavailable
- **WHEN** Apps shows an app whose saved inputs include `hand` on a platform where Hand input does not run
- **THEN** Hands is neither listed nor named in the summary, no unavailable explanation is shown, and saving other input choices keeps `hand` in the saved inputs

#### Scenario: Busy dropdown
- **WHEN** a dropdown shows its busy spinner while a choice saves
- **THEN** the spinner is vertically centred in the dropdown button
