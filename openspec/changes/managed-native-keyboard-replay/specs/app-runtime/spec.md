# App runtime delta

## ADDED Requirements

### Requirement: Automatic managed keyboard adapter binding

The runtime SHALL bind a managed keyboard adapter only after its current app policy and cancellation hooks are ready and the compiled native backend supports the same keyboard route. Discovery SHALL not infer support from a codec or copied metadata. Runtime teardown SHALL retire keyboard work and preserve the exact cleanup-only path. Older and unmanaged peers SHALL retain ordinary live keyboard input without receiving replay authority.

#### Scenario: Compatible current Desktop app
- **WHEN** an authorized managed Desktop document has a ready runtime and a matching real keyboard backend
- **THEN** its current consumer advertises the implemented keyboard route with core-owned enabled policy and proven state-record support
- **AND** managed hand adapters remain unadvertised

#### Scenario: Keyboard is disabled
- **WHEN** a supported keyboard route is disabled by launch policy or its sink is unavailable
- **THEN** adoption refuses the supported track rather than silently omitting it

#### Scenario: Missing native implementation or older runtime
- **WHEN** only the generic codec, native lane or an older runtime is present
- **THEN** no keyboard replay capability is inferred and ordinary live typing remains compatible
