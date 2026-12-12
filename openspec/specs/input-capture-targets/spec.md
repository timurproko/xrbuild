# input-capture-targets Specification

## Purpose

Provides passive, scoped identity/policy/lifecycle and source clock metadata for capturing input from an already-running target without granting acquisition or replay authority.

## Requirements

### Requirement: Authoritative scoped capture targets

Core SHALL publish bounded capture-target snapshots/subscriptions to the selected extension owner. Descriptors SHALL bind actual run/session epoch, header identity, enabled kinds, running state and acknowledged Pause with a monotonic transition time. Discovery SHALL NOT acquire devices, write defaults or register a replay consumer.

#### Scenario: Unsupported enabled kind
- **WHEN** an app enables an input kind without a capture adapter
- **THEN** its capture eligibility is unavailable rather than silently selecting a supported subset

#### Scenario: Target replacement
- **WHEN** a run/session ends or is replaced
- **THEN** its old descriptor retires and delayed capture controls cannot attach to the replacement

### Requirement: Original clock and source provenance

Capture metadata SHALL expose explicit source clock mapping/uncertainty and source/observation epochs while preserving original sample clocks. Launch metadata SHALL retain the resolved provider version or explicit unknown. Age/receipt time SHALL NOT substitute for a clock mapping.

#### Scenario: Fresh empty publication
- **WHEN** a valid source publishes zero hands with acceptable mapping/freshness
- **THEN** it qualifies as actual available input without inventing detected hands

#### Scenario: Invalid mapping
- **WHEN** clock mapping becomes unavailable, discontinuous or exceeds its uncertainty bound
- **THEN** capture refuses or ends honestly rather than assigning receipt-time offsets

### Requirement: Acknowledged Hands Pause

Standalone Hands Pause SHALL be bound to the authenticated owning page/session and acknowledged by the backend. Capture SHALL observe that acknowledged state independently of render frames. Existing app Pause SHALL retain its acknowledged lifecycle semantics.

#### Scenario: Another page attempts Pause
- **WHEN** a request lacks the current owning page/session authority
- **THEN** it cannot pause capture or alter the owner's session

#### Scenario: Long paused interval
- **WHEN** the current target pauses for sixty wall seconds and resumes
- **THEN** its recording active time remains frozen throughout and resumes without accumulating paused input
