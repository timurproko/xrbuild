# App runtime delta

## ADDED Requirements

### Requirement: Automatic managed mouse adapter binding

The runtime SHALL bind a managed mouse adapter only after its current app policy, surface mapping and cancellation hooks are ready and the compiled native backend supports the same route. Discovery SHALL not infer support from a codec or copied metadata. Runtime teardown SHALL retire mouse work and preserve the exact cleanup-only path. Older and unmanaged peers SHALL retain ordinary live input without receiving replay authority.

#### Scenario: Compatible current Desktop app
- **WHEN** an authorized managed Desktop document has a ready runtime surface and matching real mouse backend
- **THEN** its current consumer advertises the implemented mouse route with core-owned enabled policy and proven state-record support
- **AND** keyboard, text and managed hand adapters are not advertised by that mouse registration

#### Scenario: Mouse is disabled or sink unavailable
- **WHEN** a supported mouse route is disabled by launch policy or loses its required sink or mapping
- **THEN** adoption refuses the supported track rather than silently omitting it or inventing another target

#### Scenario: Missing native implementation or older runtime
- **WHEN** only the generic codec, native lane or older runtime is present
- **THEN** no real mouse replay capability is inferred and ordinary live input remains compatible

### Requirement: Source-scoped runtime mouse cancellation

Runtime interaction and component-pointer handling SHALL distinguish leased mouse cancellation from ordinary pointer release. It SHALL clear owned press, drag and capture without activation, preserve unrelated input ownership and suppress stale follow-on clicks. A cancellation notification SHALL not be described as rollback of arbitrary application side effects.

#### Scenario: Cancel at a pressed target
- **WHEN** a replay discontinuity cancels a pressed interaction or component target
- **THEN** the runtime emits cancellation rather than normal release activation and a delayed old up or click cannot activate it

#### Scenario: Fresh eligible gesture after cancellation
- **WHEN** cancellation is followed by observed neutral state and a later new eligible down and up
- **THEN** ordinary mouse interaction and supported browser defaults work again without permanent suppression

#### Scenario: Rendering stays paused
- **WHEN** the current app has paused animation callbacks and receives mouse reset or release
- **THEN** cancellation and applied acknowledgement complete without advancing rendering, app simulation or unrelated input state
