# Spec Delta

## Purpose

Let people bring provider API keys into XR Build once and let panel features and apps use a chosen provider and model, with the keys kept out of projects and packages.

## ADDED Requirements

### Requirement: Providers and key stores are adapters

Each provider and key store SHALL be an adapter that declares its identity, settings fields and capabilities. A provider adapter SHALL test a key, list models and chat with text, JSON schema, input images and streaming, and SHALL make images where the provider offers them. Core SHALL NOT name a provider.

#### Scenario: Add a provider
- **WHEN** a provider is chosen in the Add provider list
- **THEN** a card with that adapter's fields appears and the provider cannot be chosen again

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

The Key storage list SHALL offer a cloud key store first and This PC second. The cloud key store SHALL sign in with OAuth and PKCE, keep only its refresh token locally in Windows Credential Manager, save each tested key to its write-only secret store as a gateway provider key and call through the gateway. Creating anything in the cloud account SHALL need the person's consent.

#### Scenario: Not signed in
- **WHEN** the cloud key store is selected and not signed in
- **THEN** Add key is off and says to sign in first

### Requirement: Changing the key store never loses keys by surprise

Signing out SHALL keep the saved keys. Switching from This PC SHALL move its keys to the cloud store. Leaving the cloud store SHALL need confirmation, because it removes the keys.

#### Scenario: Sign out
- **WHEN** the person signs out of the cloud key store
- **THEN** the keys stay saved and are unused until the next sign-in

### Requirement: Usage is counted, content is not

The plugin SHALL count tokens per provider and month. It SHALL NOT keep prompts, answers or images.

#### Scenario: A call finishes
- **WHEN** a chat call returns usage
- **THEN** the provider's tokens this month grow by that amount and no prompt text is stored
