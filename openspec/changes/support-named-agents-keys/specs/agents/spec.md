## ADDED Requirements

### Requirement: A provider holds several named keys

An added provider SHALL hold any number of saved keys, each tested before it is stored and named uniquely among all saved keys. In the cloud key store each key SHALL have its own secret and its own gateway provider configuration whose alias is the key's id. On This PC each key SHALL have its own credential. The provider's first saved key SHALL be its default.

#### Scenario: Add a second key to a provider
- **WHEN** the person adds a key named Showroom to a provider that already has a saved key
- **THEN** the cloud key store holds a second secret and a second provider configuration with its own alias
- **AND** both keys stay saved and usable

#### Scenario: A name is already used
- **WHEN** a key is added with the name of another saved key
- **THEN** it is refused before it is tested and nothing is stored

#### Scenario: Delete the provider's default key
- **WHEN** the provider's first key is deleted and another key remains
- **THEN** the next key becomes the provider's default and its secret and configuration stay unchanged

#### Scenario: A key saved by the single-key version
- **WHEN** Agents loads settings saved when a provider held one key
- **THEN** that key becomes the provider's default key with its name, secret and configuration unchanged
- **AND** no request is sent to the cloud account

### Requirement: Calls use the chosen key and never another

A chat or image call MAY name one of its provider's saved keys, and a call naming none SHALL use the provider's default key. The plugin SHALL send the call with exactly that key. It SHALL refuse a call naming a key that is not saved, before any provider request and with a reason saying to choose another key, and SHALL NOT send it with another key.

#### Scenario: A call names a key
- **WHEN** a call names the provider's Showroom key
- **THEN** the provider request carries the Showroom key's alias and no other key is used

#### Scenario: The named key is gone
- **WHEN** a call names a key that is no longer saved
- **THEN** it is refused with a reason saying to choose another key and no provider request is sent

## MODIFIED Requirements

### Requirement: Usage is counted, content is not

The plugin SHALL count tokens per provider, per key and per month. It SHALL NOT keep prompts, answers or images.

#### Scenario: A call finishes
- **WHEN** a chat call returns usage
- **THEN** the tokens this month of its provider and of the key it used grow by that amount and no prompt text is stored

### Requirement: A relay in the person's account lets packaged apps use AI

Settings > Agents SHALL set up a relay in the person's Cloudflare account only after a consent that names the price, and only while Key storage is Cloudflare and signed in. The relay SHALL alone hold the gateway token. A package SHALL carry only the relay address and the app id. The relay SHALL send each call with the key its app chose and SHALL know saved keys only by id. An older relay SHALL be updated in place.

#### Scenario: Consent first
- **WHEN** setup is requested without consent
- **THEN** nothing is created in the account

#### Scenario: Key storage is This PC
- **WHEN** Key storage is This PC
- **THEN** the Relay field says to set Key storage to Cloudflare first, the relay switch is disabled and setup is refused

#### Scenario: Enable the relay
- **WHEN** the person turns the Packaged apps switch on
- **THEN** Agents requests any missing permissions and shows the existing price confirmation before provisioning the relay

#### Scenario: Disable the relay
- **WHEN** the person turns the switch off and confirms removal
- **THEN** Agents removes the relay and shows the switch off once removal is confirmed

#### Scenario: Setup or removal does not finish
- **WHEN** the person cancels setup or removal, or the operation fails
- **THEN** the switch and status continue to reflect the last confirmed state

#### Scenario: A packaged app uses its chosen key
- **WHEN** a packaged app whose AI settings chose the Showroom key calls the relay after its Build or Publish
- **THEN** the relay sends the call with the Showroom key's alias

#### Scenario: A packaged app's chosen key was deleted
- **WHEN** the key an app chose has been deleted and the app calls the relay
- **THEN** the relay refuses the call with a reason saying to choose another key and build or publish again
- **AND** it forwards nothing to the provider

#### Scenario: Update a relay set up by an earlier version
- **WHEN** Settings > Agents finds a relay running older code
- **THEN** it updates the relay's code in place, keeping its gateway token, admin token and devices
- **AND** a failed update shows its reason under Packaged apps, and an app that chose a named key is not synced to that relay

### Requirement: Saved key actions live in the Agents table

Settings > Agents SHALL show one row per saved key in a table immediately below Add provider, under a counted Saved keys heading. Rows SHALL show Name, Provider, Date, Tokens and Status in that order, followed by a three-dot menu using shared panel patterns. Status SHALL use plain text. Key values SHALL NOT appear in the table. Provider settings SHALL remain separate from key actions. An enabled provider SHALL keep its Add key button while it has keys.

#### Scenario: Identify a Cloudflare secret in the panel
- **WHEN** a Cloudflare key appears in the table
- **THEN** Name matches Secrets Store and Date shows the creation date if available
- **AND** Tokens shows usage this month

#### Scenario: Several keys for one provider
- **WHEN** a provider has two saved keys
- **THEN** the table shows a row for each key with its own tokens and menu
- **AND** the provider's first key says Provider default under its name

#### Scenario: Manage an existing key
- **WHEN** the person opens a saved key's menu
- **THEN** it offers Test, Replace and Delete for that key, using the existing test and replacement flows

#### Scenario: Add or replace a provider key
- **WHEN** the person opens Add key or Replace
- **THEN** the dialog shows brief instructions, a plain provider link when available and a masked key field with an eye button labelled Show key or Hide key
- **AND** Add key requires a name, Replace keeps the existing name, and Save still tests the key before storing it

#### Scenario: Confirm deletion of a Cloudflare secret
- **WHEN** the person chooses Delete for a Cloudflare key
- **THEN** XR Build's confirmation dialog names the secret and warns that its AI requests will fail and deletion cannot be undone
- **AND** the person can use Cancel or Delete without retyping the name

#### Scenario: Delete a key without removing its provider
- **WHEN** the person confirms Delete in the key menu and the selected store confirms removal
- **THEN** the row disappears, its provider remains with its Add key button, and the key is gone from the selected store

#### Scenario: There are no saved keys
- **WHEN** no saved key remains
- **THEN** the Saved keys table is not shown and no placeholder row takes its place

#### Scenario: A metadata refresh is in progress
- **WHEN** Settings > Agents is refreshing after it has a state to show
- **THEN** it keeps the normal layout and last known rows without replacing them with loading placeholders

### Requirement: The app AI tab identifies the provider key

The app AI tab SHALL show Provider, Provider key, Model and token limits in that order. Provider key SHALL offer Provider default, which names the provider's default key, and each saved key of the provider by name, and the app's calls SHALL use the chosen key. A chosen key that is no longer saved SHALL stay selected as not available, with an error, until another key is chosen.

#### Scenario: An app has no configured provider
- **WHEN** no provider is configured for the app
- **THEN** the tab says Not configured and shows empty values for unavailable provider key and model fields

#### Scenario: Choose a key for an app
- **WHEN** the person chooses the Showroom key in an app's AI tab
- **THEN** the app's runs started in the panel use the Showroom key, and so do its packages after its next Build or Publish

#### Scenario: The chosen key was deleted
- **WHEN** the key an app chose is deleted
- **THEN** Provider key shows Deleted key (not available) with an error saying to choose another key
- **AND** the app's AI calls are refused instead of using another key

#### Scenario: Choose another provider
- **WHEN** the person chooses another provider in an app's AI tab
- **THEN** Provider key returns to Provider default
