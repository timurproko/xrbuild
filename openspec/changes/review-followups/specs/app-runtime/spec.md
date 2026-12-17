# App runtime delta

## ADDED Requirements

### Requirement: Apps can cancel owned input at fullscreen close takeover

The public runtime SHALL let an app register a synchronous input cancellation callback and unregister it. Each active callback SHALL run once per fullscreen close confirmation takeover in its document, without replacing automatic key release or input guarding. A failing callback SHALL NOT interrupt takeover or other callbacks.

#### Scenario: A held key belongs to a canvas inside a closed shadow root
- **GIVEN** a focused canvas inside a closed shadow root tracks a held key and its app has registered input cancellation
- **WHEN** the person opens fullscreen close confirmation
- **THEN** the app callback can clear the held key even though capture can see only the shadow host
- **AND** modal-owned repeats and the physical release do not reach the canvas

#### Scenario: Registration is removed
- **WHEN** an app unregisters its callback and the person later opens fullscreen close confirmation
- **THEN** the removed callback is not invoked
