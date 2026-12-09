## MODIFIED Requirements

### Requirement: Azure publisher is bundled and off by default

The product SHALL bundle an Azure publisher plugin that is disabled until the user enables it in Settings. While disabled it SHALL add no Publisher entry, start no process and contact no service. It SHALL ship no account, site, key or default destination. The plugin switch alone SHALL enable the publisher: the plugin SHALL have no separate publisher switch.

#### Scenario: Fresh installation
- **WHEN** a user opens the Publish tab without enabling the plugin
- **THEN** the Publisher list contains no Azure entry

#### Scenario: Enabled
- **WHEN** the user enables the plugin in Settings
- **THEN** an Azure entry appears in the Publisher list of WebXR apps

#### Scenario: One switch
- **WHEN** the user opens the Azure plugin's settings
- **THEN** the account and destination settings show below the plugin switch with no second Azure switch, and turning the plugin off removes the Azure entry from the Publisher list
