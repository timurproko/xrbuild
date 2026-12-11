# Recorder storage foundation delta

## MODIFIED Requirements

### Requirement: Embedded recorder ownership

The recorder SHALL be a core-owned embedded plugin owning library UI, codecs and bounded storage writing/recovery. It SHALL reach core only through published plugin contracts. Core SHALL supply neutral hosting, not recorder-specific codecs or library services. This storage slice SHALL NOT enable production capture controls, native observation or playback backends.

#### Scenario: Plugin not selected or disabled
- **WHEN** the recorder plugin is unavailable or disabled
- **THEN** its contributions are absent, acquisition continues unchanged and existing recordings remain untouched

#### Scenario: Foundation installed without source integration
- **WHEN** the multi-track storage foundation is present but no production capture lifecycle is delivered
- **THEN** Record remains unavailable and storage helpers alone cannot start acquisition or inject input

### Requirement: Readable raw format validation

The plugin SHALL retain readable v2 hand JSON validation and add typed v3 container validation. Hand data SHALL preserve panel-metre provider-published coordinates, source/session/epoch, original clocks, native signals/confidences and capabilities without playback-setting authority. Observation sequence SHALL remain distinct from frame sequence. Storage support alone SHALL NOT claim production capture exists.

#### Scenario: Precision and empty publications
- **WHEN** validation and serialization process native fields, repeated poses or zero-hand publications
- **THEN** finite numeric values including signed zero and original evidence round-trip without invented gestures or discarded observations

#### Scenario: Invalid raw document
- **WHEN** a document contains unsupported provenance, malformed/nonfinite frame values or out-of-order observations
- **THEN** validation refuses it rather than relabelling it as valid raw data

#### Scenario: Multiple input kinds
- **WHEN** a v3 clip carries separate hand, mouse and keyboard tracks
- **THEN** the hand payload retains its v2 codec and all tracks share the validated active timeline without changing old v2 files
