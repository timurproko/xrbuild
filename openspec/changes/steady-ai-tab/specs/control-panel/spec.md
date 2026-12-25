# Control-panel spec delta

## ADDED Requirements

### Requirement: The AI tab stays drawn while it reads

An app's AI tab SHALL keep its controls and last known values when the Apps page redraws its Settings card, and SHALL change only when a read answers differently. Before its first answer it SHALL show the same controls disabled, with Provider and Model reading Refreshing, and never a placeholder line.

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

Tokens per call and Calls per minute SHALL share one settings column as compact number fields. The note under the AI fields SHALL be one sentence without a link: the reason no provider is ready, or "Calls use your own key through the provider you chose." when one is.

#### Scenario: A provider is ready

- **WHEN** an app's AI tab is shown and an AI provider is ready
- **THEN** Tokens per call and Calls per minute sit side by side in one column and the note reads "Calls use your own key through the provider you chose."
