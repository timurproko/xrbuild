# agents Specification

## Purpose

Let people bring provider API keys into XR Build once and let panel features and apps use a chosen provider and model, with the keys kept out of projects and packages.

## Requirements

### Requirement: Providers and key stores are adapters

Each provider and key store SHALL be an adapter that declares its identity, settings fields and capabilities. A provider adapter SHALL test a key, list models and chat with text, JSON schema, input images and streaming, and SHALL make images where the provider offers them. Core SHALL NOT name a provider.

#### Scenario: Add a provider
- **WHEN** a provider is chosen in the Add provider list
- **THEN** a section with that adapter's fields appears and the provider cannot be chosen again

### Requirement: A key is saved only once the provider accepts it

The page SHALL send a typed key once, masked until shown. The plugin SHALL test it and store it only when the provider accepts it. Replacing a key SHALL keep the old key until the new one passes.

#### Scenario: Rejected key
- **WHEN** the provider rejects the typed key
- **THEN** nothing is stored, the reason is shown and any earlier key keeps working

### Requirement: Keys stay out of every other place

A key SHALL NOT appear in plugin settings, `xrb-plugins.json`, any page or API answer, logs, job output or packages.

#### Scenario: Search after use
- **WHEN** a key has been saved and used for a call
- **THEN** its value is found only in the key store

### Requirement: Key storage is a list

The Key storage list SHALL offer a cloud key store first and This PC second. The cloud key store SHALL sign in with OAuth and PKCE through XR Build's own OAuth client, never a client id the person enters, keep only its refresh token locally in Windows Credential Manager, save each tested key to its write-only secret store as a gateway provider key and call through the gateway. Creating anything in the cloud account SHALL need the person's consent.

#### Scenario: Not signed in
- **WHEN** the cloud key store is selected and not signed in
- **THEN** Add key is off and says to sign in first

#### Scenario: Build without an OAuth client
- **WHEN** the cloud key store is selected in a build that ships no OAuth client id
- **THEN** its sign-in button is off, one hint line says sign-in is not set up in this version, and no client id field shows

### Requirement: Changing the key store never loses keys by surprise

Signing out SHALL keep the saved keys. Switching from This PC SHALL move its keys to the cloud store. The plugin SHALL tell the page what leaving the cloud store does, and the page SHALL ask for confirmation only when leaving removes keys. Leaving while signed in SHALL delete the keys from the account. Leaving while signed out SHALL delete nothing, keep the account's records and say the keys stay in the account.

#### Scenario: Sign out
- **WHEN** the person signs out of the cloud key store
- **THEN** the keys stay saved and are unused until the next sign-in

#### Scenario: Leave while signed out
- **WHEN** the person switches to This PC while signed out of the cloud key store
- **THEN** nothing is deleted, no confirmation is asked, and the notice says the keys stay in the account

#### Scenario: Remove a key while signed out
- **WHEN** the person removes a key while signed out of the cloud key store
- **THEN** the removal is refused with a message to sign in first and the key stays

### Requirement: Moves and removals never orphan or lose a key

A key or provider removal SHALL keep its record until the account confirms the delete, and SHALL be refused while signed out. A move from This PC that stops partway SHALL keep every unmoved key and SHALL NOT send an already moved key again on retry.

#### Scenario: A move stops partway
- **WHEN** one key cannot be saved to the cloud store during the move
- **THEN** every key stays saved, the notice says some could not be moved, and the retry sends only the unmoved keys

### Requirement: Usage is counted, content is not

The plugin SHALL count tokens per provider and month. It SHALL NOT keep prompts, answers or images.

#### Scenario: A call finishes
- **WHEN** a chat call returns usage
- **THEN** the provider's tokens this month grow by that amount and no prompt text is stored

### Requirement: A relay in the person's account lets packaged apps use AI

Settings > Agents SHALL set up a relay in the person's Cloudflare account only after a consent that names the price, and only while Key storage is Cloudflare and signed in. The relay SHALL alone hold the gateway token. A package SHALL carry only the relay address and the app id.

#### Scenario: Consent first
- **WHEN** setup is requested without consent
- **THEN** nothing is created in the account

#### Scenario: Key storage is This PC
- **WHEN** Key storage is This PC
- **THEN** the Relay field says to set Key storage to Cloudflare first, its Set up relay button is off and setup is refused

### Requirement: Every call is signed and replays are refused

A call SHALL be signed with the device's key over its body, time and a nonce. The relay SHALL refuse a call that is stale, replayed, altered, from an unknown device or from a device of another app, and SHALL check the app's provider, model and limits before adding a key.

#### Scenario: Replayed call
- **WHEN** the same signed call is sent twice
- **THEN** the second is refused

### Requirement: Provisioning and limits are visible settings

Settings > Agents SHALL show every relay setting with its current value and what it does, and SHALL list devices with name, state, last call and tokens this month, and Allow, Deny and Revoke. A published page SHALL always wait for approval. The relay SHALL keep no prompt, answer, key or private key.

#### Scenario: Revoke
- **WHEN** a device is revoked
- **THEN** its next call is refused

### Requirement: The Agents page uses the panel's settings fields

The Agents page SHALL be drawn with the settings card's own sections, fields and list rows. Key storage, Providers, each added provider and Packaged apps SHALL be sections under a heading, with fields two to a row and a field's note as the hint under it. An account, a key and the relay SHALL show a status pill beside normal buttons. Text under a field SHALL be a hint or an error, never an empty state, and the fields SHALL stay drawn while the page loads.

#### Scenario: Choose where keys are stored
- **WHEN** the person opens Store keys in
- **THEN** each store shows its name on one line without its note, and the chosen store's note is the hint under the dropdown

#### Scenario: No provider added
- **WHEN** no provider has been added
- **THEN** only the one-column Add provider dropdown shows, with no line saying the list is empty

#### Scenario: Signed in
- **WHEN** the cloud key store is signed in
- **THEN** the Account field shows a green Signed in pill, a Sign out button and the account name as its hint

#### Scenario: Provider switched off
- **WHEN** an added provider's switch is turned off
- **THEN** its section keeps its name, its switch and Remove, and shows no chip and no fields

#### Scenario: No model chosen
- **WHEN** a provider has a saved key and no default model
- **THEN** its Default model dropdown says Choose a model

#### Scenario: Relay before sign-in
- **WHEN** the cloud key store is not signed in
- **THEN** the Relay field shows a Not set up pill, its Set up relay button off and a hint saying to sign in first

#### Scenario: No device yet
- **WHEN** the relay is ready and no device has registered
- **THEN** no Devices heading or list shows and no line says the list is empty

#### Scenario: Page loads
- **WHEN** the page waits for its first answer
- **THEN** Store keys in and Add provider are drawn, off, and say Refreshing
