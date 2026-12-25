# Control-panel spec delta

## ADDED Requirements

### Requirement: The AI tab stays drawn while it reads

An app's AI tab SHALL keep its controls and last known values when the Apps page redraws its settings cards, and SHALL change only when a read answers differently. Before its first answer it SHALL show the same controls disabled, with Provider and Model reading Refreshing, and never a placeholder line.

#### Scenario: Apps page redraws

- **WHEN** the Apps page redraws while an app's AI tab is shown and the AI settings and providers are unchanged
- **THEN** the AI tab shows the same controls and values throughout, with no loading state

#### Scenario: A provider stops being ready

- **WHEN** the Apps page redraws after the last ready AI provider loses its key
- **THEN** the AI tab's note reads "No AI provider is ready; add a key in Settings > Agents." and Allow AI cannot be switched on

#### Scenario: First read

- **WHEN** an app's AI tab opens before its first read answers
- **THEN** Allow AI, Provider, Model, Tokens per call and Calls per minute show disabled, with Provider and Model reading Refreshing

### Requirement: AI tab layout and note

Tokens per call and Calls per minute SHALL share one settings column as compact number fields. The note under the AI fields SHALL be one sentence without a link: the reason no provider is ready, or "Calls use your own key through the provider you chose." when one is. The note and any problem reading or saving the AI settings SHALL sit under the fields, as wide as them.

#### Scenario: A provider is ready

- **WHEN** an app's AI tab is shown and an AI provider is ready
- **THEN** Tokens per call and Calls per minute sit side by side in one column and the note reads "Calls use your own key through the provider you chose."

#### Scenario: A read is refused

- **WHEN** the panel refuses to read an app's AI settings
- **THEN** the AI tab keeps its controls, disabled, and shows the panel's reason under them, as wide as the fields
- **AND** the next read that succeeds replaces the reason with the note and enables the controls

### Requirement: AI settings sit in the Application card

The Application card SHALL hold the app's AI tab after its own and library sections, for every app and without waiting for the plugin list. Run presets SHALL neither keep nor apply AI settings: saving a preset, applying one and resetting the Run values SHALL leave the app's AI settings as they are.

#### Scenario: AI tab in the Application card
- **WHEN** an app's settings cards are shown
- **THEN** the Application card has an AI tab with Allow AI off, a Provider choice that starts at Choose, a Model, Tokens per call and Calls per minute
- **AND** changes are saved on this PC and apply to the app's next AI call

#### Scenario: Headset app before the plugin list answers
- **WHEN** a Headset app's settings cards are shown before the plugin list has answered, and AI is the saved Application tab
- **THEN** the Application card already has its AI tab and keeps it selected
- **AND** the Runtime card has no AI tab

#### Scenario: Run presets leave AI settings alone
- **WHEN** a Run preset is saved, the app's AI settings change, and the preset is applied or the Run values are reset
- **THEN** the preset holds only Run values and the AI settings stay as changed

## MODIFIED Requirements

### Requirement: Collapsed Settings shows sections as tabs

The lower settings card in Run, Publish and Build SHALL show one applicable section at a time when collapsed. Tabs SHALL default to RUNTIME, MOUSE, HANDS, DEBUG and RENDER where applicable. Expanded, the visible sections SHALL stack in tab order: the first tab labels the card, and each later tab labels its section. Only the chevron SHALL toggle collapse. A separate Application card SHALL follow in either view, without an Application tab or divider in the settings card.

#### Scenario: Reorder tabs
- **WHEN** the person reorders a visible Runtime tab and reloads
- **THEN** browser-local order is restored in both views and Application remains below Runtime outside the drag sources and drop targets
- **AND** a temporarily hidden tab retains its saved place when it becomes applicable again

#### Scenario: Expand with Hands first
- **WHEN** the person moves Hands above Runtime and expands the settings card
- **THEN** the card title is Hands, with no duplicate Hands heading above its fields, and Runtime has its own heading above its fields
- **AND** the Hands adjustment control remains available

#### Scenario: Expand after the leading section becomes unavailable
- **WHEN** the leading saved section is hidden and the person expands the settings card
- **THEN** the card title uses the first visible section's tab label, and later sections each keep their own heading

#### Scenario: Publish after a Headset build
- **WHEN** the person switches from Build to Publish or Run
- **THEN** Runtime and Application remain present and use the active Run platform regardless of the Build card's package target

#### Scenario: Keyboard and focus
- **WHEN** a person navigates compact Runtime and opens the Run preset menu by keyboard
- **THEN** Left and Right navigate visible tabs, Home and End reach the first and last visible tabs, and the preset menu supports Arrow keys, Enter and Escape with visible focus and focus returned to its trigger on dismissal
- **AND** the expanded Application controls remain in the page's ordinary focus order outside Runtime's tablist

#### Scenario: Reload with an obsolete selection
- **WHEN** compact Runtime opens with App or a former library or controller tab remembered
- **THEN** the first visible Runtime tab is selected and remembered instead, and Application remains visible below it

#### Scenario: AI tab
- **WHEN** an app's settings cards are shown on any platform
- **THEN** the Runtime card has no AI tab, and the app's AI tab is in the Application card
