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

### Requirement: Every call is signed and replays are refused

A call SHALL be signed with the device's key over its body, time and a nonce. The relay SHALL refuse a call that is stale, replayed, altered, from an unknown device or from a device of another app, and SHALL check the app's provider, model and limits before adding a key.

#### Scenario: Replayed call
- **WHEN** the same signed call is sent twice
- **THEN** the second is refused

### Requirement: Provisioning and limits are visible settings

Settings > Agents SHALL show every relay setting with its current value and what it does, and SHALL show a counted Devices table with columns Device, Type, Tokens and Status before a three-dot menu for its permitted actions. Rows SHALL keep the last call detail and show tokens for the current month. A published page SHALL always wait for approval. The relay SHALL keep no prompt, answer, key or private key.

#### Scenario: Revoke
- **WHEN** a device is revoked
- **THEN** its next call is refused

#### Scenario: Review device actions
- **WHEN** a person opens a device's menu
- **THEN** a waiting device offers Allow and Deny, an allowed device offers Revoke, and a denied or revoked device offers Allow

#### Scenario: A device is waiting for approval
- **WHEN** a device waiting for approval has a matching code
- **THEN** its row shows the code next to its device details

### Requirement: The Agents page uses the panel's settings fields

Agents SHALL use the panel's settings sections and fields. Key storage, Providers, each added provider and Packaged apps SHALL have headings. Key storage SHALL show a standard-sized picker and a responsive row for the selected store. Packaged apps SHALL put relay status and its switch in its header. Other fields SHALL keep the two-column layout with hints and errors below controls. Fields SHALL stay drawn during refresh.

#### Scenario: Choose where keys are stored
- **WHEN** no store is selected
- **THEN** only Key storage shows, with a standard-size Select storage provider, Not signed in and a disabled Sign in button
- **WHEN** the person chooses an account-based store
- **THEN** its name appears on a row below the picker, with a status pill and a small Sign in button on the right, without repeating the store name in the button

#### Scenario: No provider added
- **WHEN** no provider has been added
- **THEN** only the one-column Add provider dropdown shows, with no line saying the list is empty

#### Scenario: Signed in
- **WHEN** the cloud key store is signed in
- **THEN** the storage row shows a green Signed in pill and a small Sign out button on the right, without an account name

#### Scenario: Provider switched off
- **WHEN** an added provider's switch is turned off
- **THEN** its section keeps only its name and switch; any saved key stays in the table

#### Scenario: No model chosen
- **WHEN** a provider has a saved key and no default model
- **THEN** its Default model dropdown says Choose a model

#### Scenario: Relay before sign-in
- **WHEN** the cloud key store is not signed in
- **THEN** the Packaged apps header shows Not set up and a disabled switch without repeating the sign-in prompt from Key storage

#### Scenario: An existing relay's status is shown
- **WHEN** a relay exists
- **THEN** the panel uses the header status and switch without showing the relay address

#### Scenario: No device yet
- **WHEN** the relay is ready and no device has registered
- **THEN** no Devices heading or table shows and no line says the list is empty

#### Scenario: Page loads
- **WHEN** the page waits for its first answer
- **THEN** the normal storage dropdown is drawn, disabled, and says Refreshing

#### Scenario: Signed out
- **WHEN** the cloud store is selected and the person is signed out
- **THEN** the same compact row shows Not signed in and a generic Sign in action without the store's name

#### Scenario: Choose a store for the first time
- **WHEN** no key store has been chosen
- **THEN** only Key storage is shown; the normal-size Select storage provider dropdown has no helper text and keeps its selected option checked once chosen

#### Scenario: An existing relay is unreachable
- **WHEN** an existing relay does not answer
- **THEN** the Packaged apps header shows Not answering with its switch still on and its error below

### Requirement: The selected cloud account confirms saved keys

While signed in, Agents SHALL reconcile its tracked keys on settings reads and after a gateway failure that may indicate a missing key. Only confirmed missing resources SHALL invalidate a saved key. The check SHALL NOT read a key value, mutate the cloud account or discard a surviving resource's reference.

#### Scenario: An external deletion makes a key unusable
- **WHEN** Settings > Agents opens or refreshes and the account confirms that a tracked secret or its gateway configuration is gone
- **THEN** the key is no longer saved or ready in the panel, and the added provider and its preferences remain

#### Scenario: A gateway call fails because the key disappeared
- **WHEN** a gateway call fails and a metadata check confirms that its key or configuration is gone
- **THEN** Agents stops reporting the key as usable without retrying the original call

#### Scenario: An account check is inconclusive
- **WHEN** the cloud account cannot confirm whether a resource exists
- **THEN** Agents keeps its last known key state instead of treating the check failure as a deletion

#### Scenario: Save a key after external deletion
- **WHEN** a newly accepted key replaces one whose cloud resources are missing
- **THEN** Agents creates the missing resources instead of updating a missing one, reuses a surviving secret if only its configuration is missing and reports the key as saved once both are in place

#### Scenario: Label a new provider secret in Cloudflare
- **WHEN** Agents creates a provider-key secret in Cloudflare Secrets Store
- **THEN** the secret's comment is `XR Build`

### Requirement: Saved key actions live in the Agents table

Settings > Agents SHALL show one row per saved key in a table immediately below Add provider, under a counted Saved keys heading. Rows SHALL show Name, Provider, Date, Tokens and Status in that order, followed by a three-dot menu using shared panel patterns. Status SHALL use plain text. Key values SHALL NOT appear in the table. Provider settings SHALL remain separate from key actions.

#### Scenario: Identify a Cloudflare secret in the panel
- **WHEN** a Cloudflare key appears in the table
- **THEN** Name matches Secrets Store and Date shows the creation date if available
- **AND** Tokens shows usage this month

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
- **THEN** the row disappears, its provider remains with a small Add key button, and the key is gone from the selected store

#### Scenario: There are no saved keys
- **WHEN** no saved key remains
- **THEN** the Saved keys table is not shown and no placeholder row takes its place

#### Scenario: A metadata refresh is in progress
- **WHEN** Settings > Agents is refreshing after it has a state to show
- **THEN** it keeps the normal layout and last known rows without replacing them with loading placeholders

### Requirement: The Cloudflare sign-in tab shows its result

The standalone Cloudflare callback tab SHALL show the result in a centered XR Build card without loading external assets. It SHALL NOT show a successful result before authorization succeeds.

#### Scenario: Authorization succeeds
- **WHEN** Cloudflare sign-in succeeds
- **THEN** the card shows a checkmark, Signed in, and You can close this tab and return to XR Build.

#### Scenario: Authorization is refused or cannot finish
- **WHEN** Cloudflare sign-in fails or is cancelled
- **THEN** the card shows an error mark, the corresponding title, and guidance to return to XR Build

### Requirement: The app AI tab identifies the provider key

The app AI tab SHALL show Provider, Provider key, Model and token limits in that order. Provider key SHALL identify the provider's only saved key without allowing a different key to be routed.

#### Scenario: An app has no configured provider
- **WHEN** no provider is configured for the app
- **THEN** the tab says Not configured and shows empty values for unavailable provider key and model fields
