## ADDED Requirements

### Requirement: Managed recorded-input document authority
Core SHALL bind managed replay registration to one running host, its actual browser main frame and current document generation. Only the exact root or core-approved Launcher-child route and its launch input policy SHALL be eligible. Navigation, document replacement, renderer loss, child transition and run retirement SHALL revoke rather than transfer that authority. Extensions SHALL NOT receive registration authority.

#### Scenario: An approved child replaces the root
- **WHEN** the current managed document changes to an explicitly approved child route
- **THEN** the old consumer permit and lease are retired
- **AND** a new consumer incarnation uses the child's core-supplied enabled kinds

#### Scenario: Unmanaged or stale registration is refused
- **WHEN** a package, ordinary browser, foreign browser/frame, unknown route or retired document attempts registration
- **THEN** no managed replay target is registered

### Requirement: Atomic managed consumer kind-set adoption
A managed consumer SHALL validate the complete broker-selected track set before changing source gates, acquire each admitted kind once and acknowledge adoption only after every selected sink applies its reset. Failed acquisition SHALL retain tentative ownership until acknowledged rollback. Applied receipts SHALL echo exact role, identity, sequence and track set. Unrelated live kinds SHALL remain untouched.

#### Scenario: One admitted sink fails
- **WHEN** one sink fails after another selected kind has acquired its gate
- **THEN** every tentative selected gate is cancelled and released through the serialized consumer boundary
- **AND** unverified cleanup cannot report live restoration or admit a replacement lease

#### Scenario: Capabilities are not inferred from codecs
- **WHEN** no real kind sink and native lane are registered
- **THEN** no production replay target or native key, text, pointer or hand delivery support is advertised

#### Scenario: Consumer application precedes the receipt
- **WHEN** a selected sink has not completed adoption or an applied control
- **THEN** neither transport receipt nor a rendered frame supplies its applied ACK
- **AND** the broker's deadline and generation fences remain authoritative
