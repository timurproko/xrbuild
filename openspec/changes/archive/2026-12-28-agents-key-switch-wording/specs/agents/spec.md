## ADDED Requirements

### Requirement: The Agents page uses the panel's settings fields and key switches

The AI plugin page SHALL keep its shared settings fields drawn through refreshes, with Settings, and Keys and Devices when their lists are available. Storage actions sit beside the picker. Enabled providers expose Add key and their supported settings. A configured relay's temporary reachability status SHALL NOT turn off its switch.

#### Scenario: Choose where keys are stored
- **WHEN** the person chooses the cloud storage view
- **THEN** its account actions appear alongside the storage picker, without repeating the store name in the action

#### Scenario: No provider added
- **WHEN** the selected store is ready but has no provider
- **THEN** Add provider is offered without an empty provider-group heading

#### Scenario: Signed in
- **WHEN** cloud storage is signed in
- **THEN** the picker marks it signed in and offers Sign out

#### Scenario: Key switched off
- **WHEN** the person switches off one saved key
- **THEN** that key is no longer used, its row stays in the table marked Off, and the provider's other keys and its saved secret are unchanged

#### Scenario: No model chosen
- **WHEN** a saved key has no valid explicit default chat model
- **THEN** the plugin chooses a basic usable chat model from the key's inventory, or shows No chat model available if none qualifies

#### Scenario: Relay before sign-in
- **WHEN** the cloud store is not signed in and has no configured relay
- **THEN** relay setup is not offered

#### Scenario: An existing relay's status is shown
- **WHEN** a relay exists
- **THEN** the panel keeps its switch and does not show the relay address

#### Scenario: No device yet
- **WHEN** the relay has no devices
- **THEN** there is no Devices tab or placeholder table; if the last device disappears while selected, the view returns to Settings

#### Scenario: Page loads
- **WHEN** the page waits for its first answer
- **THEN** it draws the storage picker and retains any known settings rather than substituting an empty provider state

#### Scenario: Signed out
- **WHEN** the cloud store is selected and signed out
- **THEN** the storage row offers Sign in and hides provider controls

#### Scenario: Choose a store for the first time
- **WHEN** no storage view preference exists for the workspace
- **THEN** This PC is the initial view and the tab can switch to cloud storage without changing any app's route

#### Scenario: An existing relay is unreachable
- **WHEN** a configured relay fails a temporary reachability read
- **THEN** its switch stays on; recent deployments show startup guidance, repeated failures outside that window show retry guidance, and successful reads clear the guidance without setup

## REMOVED Requirements

### Requirement: The Agents page uses the panel's settings fields
**Reason**: Its "Provider switched off" scenario describes a provider switch the page no longer has; each saved key has its own switch.
**Migration**: Replaced by "The Agents page uses the panel's settings fields and key switches", which keeps every other scenario and adds "Key switched off".
