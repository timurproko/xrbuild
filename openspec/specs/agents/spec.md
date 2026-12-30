# agents Specification

## Purpose

Let people bring provider API keys into XR Build once and let panel features and apps use a chosen provider and model, with the keys kept out of projects and packages.

## Requirements

### Requirement: Providers and key stores are adapters

Each provider and key store SHALL be an adapter that declares its identity, settings fields and capabilities. A provider adapter SHALL test a key, list models and chat with text, JSON schema, input images and streaming, and SHALL make images where the provider offers them. Core SHALL NOT name a provider.

#### Scenario: Add a provider
- **WHEN** a provider is chosen in Add provider
- **THEN** the adapter's section appears and its checked option is disabled until the provider is removed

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

AI settings SHALL let the person view This PC and the cloud key store separately, defaulting to This PC for a fresh workspace. The cloud key store SHALL use the product's OAuth client with PKCE and keep its refresh token in the PC's credential store. It SHALL store tested keys as write-only secrets and gateway configurations, and obtain consent before creating cloud resources.

#### Scenario: Not signed in
- **WHEN** the cloud view is selected and not signed in
- **THEN** sign-in stays in the storage row and the provider controls are not offered

#### Scenario: Build without an OAuth client
- **WHEN** the cloud view is selected in a build that ships no OAuth client id
- **THEN** its sign-in button is disabled with an explanation and no client id field shows

### Requirement: Changing the key store never loses keys by surprise

Selecting a storage view SHALL NOT move, delete or reassign keys. Signing out SHALL require confirmation and SHALL leave saved cloud keys in the account. A configured app's selected storage SHALL remain independent of the settings view.

#### Scenario: Sign out
- **WHEN** the person confirms signing out of the cloud store
- **THEN** the keys stay saved but are unavailable for local calls until sign-in

#### Scenario: Leave while signed out
- **WHEN** the person switches to the This PC view while signed out of the cloud store
- **THEN** the local keys are shown and no cloud keys are moved or deleted

#### Scenario: Remove a key while signed out
- **WHEN** a cloud key removal is requested while signed out
- **THEN** the removal is refused and the key stays

### Requirement: Moves and removals never orphan or lose a key

A key or provider removal SHALL preserve its record until the account confirms the delete or confirms the resource is already gone. Migration SHALL keep keys associated with the store that owns them without copying or deleting credentials.

#### Scenario: A move stops partway
- **WHEN** older settings are loaded after a legacy move stopped partway
- **THEN** each recorded key stays with its actual storage and confirmed cloud identities and local credential targets are preserved

### Requirement: Usage is counted, content is not

The plugin SHALL count tokens per provider, per key and per month. It SHALL NOT keep prompts, answers or images.

#### Scenario: A call finishes
- **WHEN** a chat call returns usage
- **THEN** the tokens this month of its provider and of the key it used grow by that amount and no prompt text is stored

### Requirement: A relay in the person's account lets packaged apps use AI

AI Settings SHALL provision the relay in the person's cloud account only with consent and the required permission. Its setup controls SHALL explain the price. The relay alone holds its gateway token. Packages carry only relay connection metadata, not provider keys. The relay SHALL route to the app's chosen key by id, and SHALL update older supported deployments in place.

#### Scenario: Consent first
- **WHEN** setup is requested without consent
- **THEN** nothing is created in the account

#### Scenario: Key storage is This PC
- **WHEN** This PC is selected
- **THEN** relay setup controls are not shown and setup is refused for the local store

#### Scenario: Enable the relay
- **WHEN** the person enables Packaged apps in the signed-in cloud view with a saved key
- **THEN** existing permission allows setup directly; otherwise the permission explanation asks for consent and begins authorization separately from storage sign-in

#### Scenario: Disable the relay
- **WHEN** the person turns the switch off and confirms removal
- **THEN** the relay is removed and the switch goes off after removal is confirmed

#### Scenario: Setup or removal does not finish
- **WHEN** the person cancels setup, authorization or removal, or the operation fails
- **THEN** the last confirmed state is retained; cancelling relay authorization does not sign out the storage account

#### Scenario: A packaged app uses its chosen key
- **WHEN** a packaged app configured with the Showroom key calls the relay after its Build or Publish
- **THEN** the relay uses the Showroom key's alias

#### Scenario: A packaged app's chosen key was deleted
- **WHEN** the selected key has been deleted and the app calls the relay
- **THEN** the relay refuses the call with guidance to choose another key and build or publish again, and forwards nothing

#### Scenario: Update a relay set up by an earlier version
- **WHEN** AI Settings finds a supported relay running older code
- **THEN** it updates in place, keeping its gateway token, admin token and devices; on failure it shows the reason and does not sync named-key apps to the older relay

### Requirement: Every call is signed and replays are refused

A call SHALL be signed with the device's key over its body, time and a nonce. The relay SHALL refuse a call that is stale, replayed, altered, from an unknown device or from a device of another app, and SHALL check the app's provider, model and limits before adding a key.

#### Scenario: Replayed call
- **WHEN** the same signed call is sent twice
- **THEN** the second is refused

### Requirement: Provisioning and limits are visible settings

AI Settings SHALL show relay settings with their current values and explanations: New devices (Stop now or Accept for 24 h, showing the hours left), Devices per app, Tokens per device a month and Tokens per app a month. The cloud view SHALL show a counted Devices tab when a configured relay has devices, with device, app, platform, monthly usage and status, and last-used information. Published pages always wait for approval. The relay SHALL keep no prompt, answer, key or private key.

#### Scenario: Revoke
- **WHEN** a device is revoked
- **THEN** its next call is refused

#### Scenario: Review device actions
- **WHEN** a person reviews an enrolled device
- **THEN** a waiting row offers a direct Allow and a Deny action, an allowed device offers Revoke, and a denied or revoked device offers Allow

#### Scenario: A device is waiting for approval
- **WHEN** a device is waiting and has a matching code
- **THEN** it appears before non-waiting devices, its row shows the code and the Devices tab displays a warning dot

### Requirement: The selected cloud account confirms saved keys

While signed in, AI SHALL reconcile owned key metadata using a verified parent and complete successful inventories or definitive deleted status. It SHALL keep the last known state on ambiguous reads, never read secret values and preserve a surviving secret when only the provider configuration disappears.

#### Scenario: An external deletion makes a key unusable
- **WHEN** reconciliation confirms that an owned secret or its gateway configuration is gone
- **THEN** it is no longer offered as usable, while its provider and preferences remain and an app's explicit selection becomes unavailable

#### Scenario: A gateway call fails because the key disappeared
- **WHEN** a gateway call fails and a metadata check confirms that its key or configuration is gone
- **THEN** the plugin stops reporting the key as usable without retrying the original call

#### Scenario: An account check is inconclusive
- **WHEN** the parent is unverified or the inventory is incomplete, denied or contradictory
- **THEN** no key is pruned based on that read

#### Scenario: Save a key after external deletion
- **WHEN** a newly accepted key is saved under a name whose cloud resources are missing
- **THEN** missing resources are created, a surviving secret may be reused, and the key is reported saved only when both resources are present

#### Scenario: Label a new provider secret in Cloudflare
- **WHEN** AI creates a provider-key secret in the cloud secret store
- **THEN** the comment identifies XR Build

### Requirement: Saved key actions live in the Agents table

The counted Keys tab SHALL show saved keys for the selected store in a table with name, provider, date, usage, status and row actions. Key values SHALL NOT appear in the table. Provider settings SHALL remain separate and an enabled provider SHALL keep its Add key action after saving a key.

#### Scenario: Identify a Cloudflare secret in the panel
- **WHEN** a cloud key appears in the table
- **THEN** Name matches the secret name, Date shows the creation date when available, and Tokens shows this month's usage

#### Scenario: Several keys for one provider
- **WHEN** a provider has two saved keys
- **THEN** the table shows separate rows, usage, and actions, and identifies the provider default

#### Scenario: Manage an existing key
- **WHEN** the person opens a saved key's menu
- **THEN** it offers Test, Replace and Delete for that key, and the key switch independently changes its usability

#### Scenario: Add or replace a provider key
- **WHEN** the person opens Add key or Replace
- **THEN** the dialog shows instructions, a provider link when available and a masked key that can be shown; Add requires a name, Replace keeps it, and Save tests the key before storing it

#### Scenario: Confirm deletion of a Cloudflare secret
- **WHEN** the person chooses Delete for a cloud key
- **THEN** the confirmation names the key and describes the effect without requiring the name to be retyped

#### Scenario: Delete a key without removing its provider
- **WHEN** the person confirms Delete and the selected store confirms removal or definitive absence
- **THEN** the row goes away and the provider retains its section and Add key action

#### Scenario: There are no saved keys
- **WHEN** no saved keys remain
- **THEN** the Keys tab is hidden without a placeholder row, and a selected Keys view returns to Settings

#### Scenario: A metadata refresh is in progress
- **WHEN** background or manual metadata refresh starts from a known state
- **THEN** the table keeps its existing rows and layout; Keys and Devices offer explicit Refresh, and only explicit confirmed cloud refresh failures raise a refresh toast

### Requirement: The Cloudflare sign-in tab shows its result

The standalone Cloudflare callback tab SHALL show the result in a centered XR Build card without loading external assets. It SHALL NOT show a successful result before authorization succeeds.

#### Scenario: Authorization succeeds
- **WHEN** Cloudflare sign-in succeeds
- **THEN** the card shows a checkmark, Signed in, and You can close this tab and return to XR Build.

#### Scenario: Authorization is refused or cannot finish
- **WHEN** Cloudflare sign-in fails or is cancelled
- **THEN** the card shows an error mark, the corresponding title, and guidance to return to XR Build

### Requirement: The app AI tab identifies the provider key

The app AI tab SHALL route through the selected storage, provider, named key and model. The key picker offers usable named keys for that provider and store. A chosen key that is no longer usable SHALL stay selected as unavailable; calls SHALL NOT silently switch to another payer. The key's model inventory determines the effective basic default when the app has not chosen a usable model.

#### Scenario: An app has no configured provider
- **WHEN** no provider is usable for the app
- **THEN** unavailable choices are empty, and a Configure action is offered when no usable provider exists

#### Scenario: Choose a key for an app
- **WHEN** the person chooses the Showroom key in an app's AI tab
- **THEN** panel-launched runs use that key and eligible delivered apps use it after the next Build or Publish

#### Scenario: The chosen key was deleted
- **WHEN** the key explicitly chosen by the app is deleted
- **THEN** that choice remains unavailable and calls are refused rather than using another key

#### Scenario: Choose another provider
- **WHEN** the person chooses another provider in the app's AI tab
- **THEN** an incompatible previous key selection does not carry over to the new provider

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

### Requirement: New devices are approved for 24 hours after a build

A relay SHALL approve a new installed app on its own only while an approval window is open. Each build with AI on SHALL open the window for 24 hours. The person SHALL be able to close it at once with Stop now and open it again for 24 hours with Accept for 24 h. A published page SHALL always wait for approval.

#### Scenario: A build opens the window
- **WHEN** an app is built with AI on and a new installed app registers within 24 hours
- **THEN** it is approved without Allow

#### Scenario: The window has ended
- **WHEN** 24 hours have passed since the last build or Accept for 24 h, or the person chose Stop now
- **THEN** a new device waits with its code until it is allowed

### Requirement: An app has a device cap

The relay SHALL allow at most the set number of devices per app, 10 by default and editable. A new device past the cap SHALL wait even in an open window, and Allow SHALL be refused with guidance until a device is revoked or the cap is raised.

#### Scenario: The cap is reached
- **WHEN** an app has its cap of allowed devices and another registers during an open window
- **THEN** the new device waits and Allow on it is refused

### Requirement: Devices and apps have monthly token budgets

The relay SHALL count input and output tokens per device and per app by calendar month and SHALL refuse a call, with a message naming the budget, once the device or the app has used its budget. Both budgets SHALL be editable. A call already running is not cut off.

#### Scenario: A device uses its budget
- **WHEN** a device has used its monthly tokens and calls again in the same month
- **THEN** the call is refused and other devices of the app are still answered until the app budget is used

#### Scenario: A new month
- **WHEN** a new calendar month begins
- **THEN** the counts start from zero
