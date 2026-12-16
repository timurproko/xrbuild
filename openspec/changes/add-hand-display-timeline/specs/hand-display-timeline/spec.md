## Purpose

Explain hand update delays on the managed Windows display path by joining timestamps and run-local identifiers, without recording camera or pose content.

## ADDED Requirements

### Requirement: Exact draw-to-Present lineage

The hand timeline SHALL join the contributing runtime draw to accelerated paint by compositor frame token and scoped capture identity, then to shared-texture copy submission, observed completion, Present ID and matched DXGI sync when available. It SHALL distinguish copy reuse and unavailable evidence, and SHALL NOT use pixel markers, readback or timing guesses to assign identity.

#### Scenario: Superseded draw and repeated image

- **WHEN** the compositor skips one draw and the presenter uses the same successful texture copy for two Presents
- **THEN** the skipped draw is unmatched and both Present IDs link to the same paint and copy without counting two distinct images

#### Scenario: Optional or incomplete native timing

- **WHEN** a completion query is pending, paint is uncorrelated, or DXGI stats are unavailable or disjoint
- **THEN** CPU submission and Present results remain separate observations and unavailable completion or sync evidence does not become an age measurement

### Requirement: Passive capture-to-sample lineage

The timeline SHALL record supported camera frame IDs and arrival QPC, frame-set membership and inference spans, raw callback sequence and QPC before latest-wins, and actual host-channel publication and page admission. Each traced draw SHALL report the pose sample's requested target time and the input publication IDs actually used. Correlation SHALL use scoped IDs and checked monotonic clocks.

#### Scenario: A newer raw callback replaces an older one

- **WHEN** two provider callbacks arrive before the channel selects the latest live slot
- **THEN** both before-drop observations can be recorded but only the selected observation joins that channel publication, page admission and any later sample that uses it

#### Scenario: Multiple input dependencies

- **WHEN** a draw samples from held or interpolated history rather than just the last admitted observation
- **THEN** the recorded IDs represent the actual dependencies and the sample target time is distinct from observation or arrival time

#### Scenario: Uninstrumented provider and retired identity

- **WHEN** a provider lacks camera/inference instrumentation, or a new document or source reuses a previous numeric ID
- **THEN** unavailable stages are marked as such and no correlation crosses the retired identity or invents provider internals

### Requirement: Run-scoped opt-in and bounded local export

Managed native runs SHALL offer explicit run-scoped activation and local export of one bounded timing trace. Default runs SHALL perform no timeline sampling, allocations, IPC or GPU queries. Capture SHALL not start hardware, alter ordinary input/rendering or persist into configurations, packages or later runs. Producers SHALL not wait for trace capacity, processing or I/O.

#### Scenario: Off by default

- **WHEN** a managed app starts normally or a person only opens Debug
- **THEN** timeline collection does not start, and existing behavior and unrelated diagnostics are unchanged

#### Scenario: Slow consumer or full buffer

- **WHEN** an enabled buffer, transport or query pool cannot accept more evidence within its bound
- **THEN** the affected loss is visible independently of queue capacity, the retained evidence remains bounded and the live producer continues without waiting

#### Scenario: Export from the owning run

- **WHEN** a person finishes an opted-in capture or the owning run stops
- **THEN** the local bounded export contains only allowlisted timing records, run-local IDs and counts, with incomplete tails identified and no camera imagery or joint data
- **AND** the summary gives rates and p50/p95 ages and gaps with sample counts, differentiating missing evidence from measured zero
