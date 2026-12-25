# Spec Delta

## ADDED Requirements

### Requirement: A relay in the person's account lets packaged apps use AI

Settings > Agents SHALL set up a relay in the person's Cloudflare account only after a consent that names the price, and only while Key storage is Cloudflare and signed in. The relay SHALL alone hold the gateway token. A package SHALL carry only the relay address and the app id.

#### Scenario: Consent first
- **WHEN** setup is requested without consent
- **THEN** nothing is created in the account

#### Scenario: Key storage is This PC
- **WHEN** Key storage is This PC
- **THEN** the relay card waits and setup is refused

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
