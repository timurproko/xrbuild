## ADDED Requirements

### Requirement: Enabled Desktop input tracks

A Desktop take SHALL freeze all enabled supported input kinds at start and store mouse, keyboard and enabled hands in separate v3 tracks on one active capture clock. Unsupported enabled kinds SHALL refuse Record rather than be omitted. Hands-module takes SHALL remain hands-only, excluding orbit and panel interaction. Digital tracks SHALL retain delivered focus/cancel boundaries, original clocks and source sequences.

#### Scenario: Mixed same-time input
- **WHEN** delivered mouse, keyboard and raw hands map to the same active offset
- **THEN** separate tracks retain deterministic global tie order and their own original sequences, without treating arrival order as synchronized source time

#### Scenario: Quiet track and focus gap
- **WHEN** an enabled digital input is idle or app focus is lost while the app continues running
- **THEN** its track contains a gap or remains empty while shared time advances, without fabricated moves, releases or a focus-driven Pause

#### Scenario: Delivered typing
- **WHEN** the app receives physical keys and associated text, edits, paste or composition transactions
- **THEN** keyboard capture distinguishes code, key, location, repeat and modifiers from bounded text transactions with one declared authoritative route, without reading clipboard data independently or snapshotting field values

#### Scenario: Unsupported relative mode
- **WHEN** a required pointer mode or text route cannot be faithfully observed by the current producer
- **THEN** capture refuses or ends explicitly rather than guessing absolute movement or claiming complete typing from key codes

### Requirement: Shared mixed-input durability

All tracks SHALL share the existing capture reservation, Pause intervals, independent active-time Max, bounded watermark merge, durable checkpoints and exactly-once finalization. Without verified final delivery barriers, saves SHALL remain complete:false with explicit verified-prefix integrity. Explicit recovery SHALL preserve only the bounded globally contiguous verified prefix; idle tracks SHALL NOT prevent recovery.

#### Scenario: Max during idle or Pause
- **WHEN** all input is quiet and a take pauses for sixty wall seconds before resuming
- **THEN** backend Max ignores the paused duration and finalizes once at the active-time limit, excluding events at or beyond the endpoint

#### Scenario: Mixed journals after crash
- **WHEN** explicit recovery finds a torn digital-track tail beside valid hand and idle tracks
- **THEN** it retains only the global checksum/schema-verified prefix and publishes one incomplete clip without inventing releases or text commits

#### Scenario: Overflow or concurrent stop
- **WHEN** a track exceeds admission bounds or manual stop races Max and target stop
- **THEN** the take seals honestly once, preserves its verified frontier and retains activity ownership until writer cleanup is verified

## MODIFIED Requirements

### Requirement: Local privacy and retained compatibility

Motion and typed-input recordings SHALL remain local user data, never automatically uploaded, copied into packages/source exports or placed in product sources. Documentation SHALL warn that clips and partials in the resolved integration home's recordings directory may contain app-typed text, including secure fields, without consent or field exclusions. Existing readers/files SHALL remain intact without conversion; retained v1 frozen-profile replay SHALL not implement current-target playback.

#### Scenario: Existing legacy library or packaged app
- **WHEN** the plugin is installed or an app is built/exported
- **THEN** existing files stay unchanged and private motion data is not included in output

#### Scenario: Typed fixture and diagnostics
- **WHEN** capture records app-delivered text or reports a storage/control error
- **THEN** payloads stay local, routine logs contain no typed text and tests use synthetic non-production text only
