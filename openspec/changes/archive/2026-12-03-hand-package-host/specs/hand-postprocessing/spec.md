## ADDED Requirements

### Requirement: Packaged verification has an independent bounded phase

Packaged mesh startup SHALL verify exact runtime membership and SHA-256 asynchronously in a cancellable Verifying phase with its own finite deadline. Preparing SHALL begin only after successful verification and SHALL receive the full processor allowance. Neither phase SHALL block skeleton acquisition or interaction, extend deadlines through progress, execute unchecked bytes or revive a retired launch.

#### Scenario: Hashing exceeds the preparation allowance
- **WHEN** a connected active consumer's valid runtime hashing lasts longer than the declared processor preparation allowance but remains within the verification limit
- **THEN** mesh stays Verifying, skeleton delivery continues and successful verification gives the processor its full Preparing allowance

#### Scenario: Verification deadline or cancellation
- **WHEN** verification reaches its deadline, Stop arrives or the owning launch retires before hashing completes
- **THEN** pending work terminates without spawning the processor and cannot later transition to Preparing or Ready

#### Scenario: Exact inventory remains mandatory
- **WHEN** verification finds a changed, missing, unexpected, linked or case-colliding runtime file
- **THEN** mesh fails with a bounded skeleton-only reason before processor execution, even if all other files are valid

#### Scenario: Connection watchdog remains independent
- **WHEN** no owning consumer connects within its bounded initial allowance or an admitted consumer's heartbeat expires during verification
- **THEN** the launch retires and verification cannot continue into an orphan processor, regardless of its remaining verification time

#### Scenario: Preparation and cleanup keep their bounds
- **WHEN** a verified processor never acknowledges readiness, sends endless progress, crashes or ignores Stop
- **THEN** its preparation deadline and owned-tree termination checks remain enforced independently of verification time

### Requirement: Verification status preserves older mesh peers

Current capable consumers SHALL distinguish Verifying from Preparing without treating either as Ready or drawing. Older consumers SHALL receive only their negotiated state vocabulary, with unchanged preparation and processor protocol behavior. Capability negotiation SHALL NOT alter skeleton/provider ABI, pose admission, retained-geometry policy or live panel preparation semantics.

#### Scenario: Current consumer sees verification
- **WHEN** a consumer negotiates verification-phase reporting with a packaged host
- **THEN** it accepts and exposes Verifying while keeping applied and drawing generation unset until acknowledged readiness

#### Scenario: Older consumer connects
- **WHEN** a consumer lacks verification-phase reporting support
- **THEN** the host uses a compatible non-ready startup state while keeping independent internal deadlines and all existing authentication and epoch fences
