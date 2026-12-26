## MODIFIED Requirements

### Requirement: The AI tab stays drawn while it reads

An app's AI tab SHALL keep its controls and last known values when the Apps page redraws its settings cards, and SHALL change only when a read answers differently. Before its first answer it SHALL show the same controls disabled, with Provider, Provider key and Model reading Refreshing, and never a placeholder line.

#### Scenario: Apps page redraws

- **WHEN** the Apps page redraws while an app's AI tab is shown and the AI settings and providers are unchanged
- **THEN** the AI tab shows the same controls and values throughout, with no loading state

#### Scenario: A provider stops being ready

- **WHEN** the Apps page redraws after the last ready AI provider loses its key
- **THEN** the AI tab shows the Not configured row above its disabled controls

#### Scenario: Plugin services are away

- **WHEN** the Apps page redraws while the panel reloads its plugin services or waits for a rebuild to load them
- **THEN** the AI tab keeps the controls, values and providers it showed before, and does not show the Not configured row

#### Scenario: First read

- **WHEN** an app's AI tab opens before its first read answers
- **THEN** Allow AI, Provider, Provider key, Model, Tokens per call and Calls per minute show disabled, with Provider, Provider key and Model reading Refreshing

### Requirement: AI tab layout and note

Tokens per call and Calls per minute SHALL share one settings column as compact number fields. While an AI provider is ready the AI tab SHALL show no note under its fields. While none is ready it SHALL show a Not configured row above the disabled controls, with a small Configure button that opens the Plugins page with the Agents plugin selected. A problem reading or saving the AI settings SHALL sit under the fields, as wide as them.

#### Scenario: A provider is ready

- **WHEN** an app's AI tab is shown and an AI provider is ready
- **THEN** Tokens per call and Calls per minute sit side by side in one column and no note follows the fields

#### Scenario: No provider is ready

- **WHEN** an app's AI tab is shown and no AI provider is ready
- **THEN** the tab shows one row reading Not configured with a small Configure button
- **AND** it leaves the unavailable Provider, Provider key and Model choices empty and keeps the app's saved AI settings

#### Scenario: Configure

- **WHEN** a person presses Configure on the Not configured row
- **THEN** the Plugins page opens with the Agents plugin selected

#### Scenario: A read is refused

- **WHEN** the panel refuses to read an app's AI settings
- **THEN** the AI tab keeps its controls, disabled, and shows the panel's reason under them, as wide as the fields
- **AND** the next read that succeeds removes the reason and enables the controls

### Requirement: AI settings sit in the Application card

The Application card SHALL hold the app's AI tab after its own and library sections, for every app and without waiting for the plugin list. Run presets SHALL neither keep nor apply AI settings: saving a preset, applying one and resetting the Run values SHALL leave the app's AI settings as they are.

#### Scenario: AI tab in the Application card
- **WHEN** an app's settings cards are shown
- **THEN** the Application card has an AI tab with Allow AI off, a Provider choice, a read-only Provider key, a Model, Tokens per call and Calls per minute
- **AND** changes are saved on this PC and apply to the app's next AI call

#### Scenario: Headset app before the plugin list answers
- **WHEN** a Headset app's settings cards are shown before the plugin list has answered, and AI is the saved Application tab
- **THEN** the Application card already has its AI tab and keeps it selected
- **AND** the Runtime card has no AI tab

#### Scenario: Run presets leave AI settings alone
- **WHEN** a Run preset is saved, the app's AI settings change, and the preset is applied or the Run values are reset
- **THEN** the preset holds only Run values and the AI settings stay as changed
