## MODIFIED Requirements

### Requirement: AI settings sit in the Application card

The Application card SHALL hold the app's AI tab after its own and library sections, for every app and without waiting for the plugin list. Run presets SHALL neither keep nor apply AI settings: saving a preset, applying one and resetting the Run values SHALL leave the app's AI settings as they are.

#### Scenario: AI tab in the Application card
- **WHEN** an app's settings cards are shown
- **THEN** the Application card has an AI tab with Allow AI off, a Provider choice, a Provider key choice reading Provider default, a Model, Tokens per call and Calls per minute
- **AND** changes are saved on this PC and apply to the app's next AI call

#### Scenario: Headset app before the plugin list answers
- **WHEN** a Headset app's settings cards are shown before the plugin list has answered, and AI is the saved Application tab
- **THEN** the Application card already has its AI tab and keeps it selected
- **AND** the Runtime card has no AI tab

#### Scenario: Run presets leave AI settings alone
- **WHEN** a Run preset is saved, the app's AI settings change, and the preset is applied or the Run values are reset
- **THEN** the preset holds only Run values and the AI settings stay as changed
