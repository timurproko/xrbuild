## MODIFIED Requirements

### Requirement: Raw provider recording provenance

The session SHALL expose validated provider frames before correction, global geometry, filtering or scene mapping. Bounded recordings SHALL preserve source/timing/sequence/capabilities/native signals without credentials or baked-in processing. Replay SHALL use a fresh epoch and the frozen profile exactly once; v2 SHALL additionally identify frozen correction settings/module identity. Existing formats SHALL remain readable without silent correction upgrades.

#### Scenario: Record and replay with adjustments
- **WHEN** a live provider stream is recorded while nonidentity global adjustments are active and later explicitly replayed
- **THEN** the file contains the raw published positions and native signals, not adjusted or filtered output
- **AND** replay uses a new epoch and the validated frozen recording-start portable profile once, without also applying the current live profile

#### Scenario: Recording ends or fills
- **WHEN** the source stops, retires its epoch or reaches a recording size, duration or frame-count bound
- **THEN** recording stops visibly with its real source provenance and no new camera session, silent drops or unbounded buffering

#### Scenario: Recording with correction active
- **WHEN** correction is active during native raw recording or retained provider-stream capture
- **THEN** recorded raw packet bytes remain exactly provider-published, never corrected joints, correction residuals or refreshed timestamps
- **AND** provider-stream format v2 stores only the checked correction identity/settings/hash alongside its frozen adjustment profile, not module code, paths or credentials

#### Scenario: Legacy recording
- **WHEN** a version-one provider recording is replayed while the live preset enables correction
- **THEN** it uses its recorded adjustment profile with correction off, without additionally applying live correction or migrating the file

#### Scenario: Version-two corrected replay
- **WHEN** a version-two recording is replayed with the matching checked module identity/hash available
- **THEN** that recorded correction configuration and adjustment profile are applied once to raw captures in a fresh replay epoch

#### Scenario: Recorded correction unavailable
- **WHEN** the module version/hash required by a version-two recording is missing or changed
- **THEN** corrected replay reports unavailable and only an explicit correction-off raw replay may proceed, without claiming identical corrected output or substituting another module

## ADDED Requirements

### Requirement: Correction-independent acquisition ownership

Correction SHALL NOT acquire or retain the native camera lease, change the launch provider snapshot or create an acquisition fallback. Preparing, failed or disabled correction SHALL leave current raw delivery available. Session Stop, owner loss and provider failure SHALL retire correction state alongside SDK state without waiting for optional mesh cleanup to prove camera release.

#### Scenario: Correction failure while source is healthy
- **WHEN** the correction stage fails while the owning provider continues publishing admitted frames
- **THEN** the session retains its source and acquisition ownership, reports correction bypass and processes current raw frames instead of restarting or replacing acquisition

#### Scenario: Stop with correction active
- **WHEN** the owning session stops or loses its authenticated owner
- **THEN** its correction epoch, paired diagnostics and SDK holds retire, and camera release still depends on the existing verified provider teardown

### Requirement: Correction clock and identity retirement

Correction history SHALL use admitted mapped capture time and source identity/epoch/sequence, not render time or solve completion. Clock discontinuity, source/session replacement, geometry or correction configuration change and hand identity retirement SHALL fence old state. Empty and stale source clearing SHALL take precedence over inferred/held correction. Appearance-only changes SHALL preserve correction state.

#### Scenario: Reused numeric hand identity
- **WHEN** a hand retires and a later hand reuses its numeric ID, or its handedness changes
- **THEN** no old correction prior, joint support or corrected output is assigned to that replacement identity

#### Scenario: Geometry update during processing
- **WHEN** a geometry or correction configuration update retires an ingress generation
- **THEN** output associated with the old generation cannot enter SDK input, gestures or mesh, and holds release without a click before new-mode input

#### Scenario: Empty or stalled source
- **WHEN** the provider reports a genuine empty frame or crosses the existing session freshness deadline
- **THEN** hands/holds clear on the existing schedule and correction cannot extend it by publishing old inferred/held joints

#### Scenario: Capture evidence clock
- **WHEN** processing completes after capture or the same source frame is rendered repeatedly
- **THEN** acquisition evidence continues ageing from its mapped supporting capture and gesture debounce does not advance without a new admitted source capture

### Requirement: Bounded same-capture comparison

The SDK SHALL expose an optional bounded raw/corrected pair with shared source identity, capture sequence and configuration token. A Hands diagnostic comparison SHALL apply the same user transform and scene mapping to both branches without changing interaction or mesh dispatch. It SHALL use existing view controls, not add capture/recorder actions, and SHALL clear on retirement/disposal.

#### Scenario: Comparison while holding
- **WHEN** the person changes Raw, Corrected or Compare drawing in the existing diagnostic view while holding an object
- **THEN** only the comparison drawing changes and interaction/mesh continue using the effective final skeleton

#### Scenario: No matching correction
- **WHEN** correction is bypassed, no same-capture result exists or its epoch retires
- **THEN** no old pose is labelled a current corrected comparison and no unbounded comparison history remains
