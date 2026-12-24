## MODIFIED Requirements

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
- **THEN** the local bounded export contains only allowlisted timing records, run-local IDs, counts and wrist positions, with incomplete tails identified, no camera imagery and no joint other than the wrist
- **AND** the summary gives rates and p50/p95 ages and gaps with sample counts, differentiating missing evidence from measured zero

#### Scenario: Capture expires while the app runs

- **WHEN** the opted-in capture reaches its time limit before the app stops
- **THEN** collection ends and the summary and download become available without stopping the app

## ADDED Requirements

### Requirement: Drawn and tracker wrist positions

An opted-in timeline SHALL record each hand a traced draw showed as its wrist position with the draw's ID, the hand's ID, whether it was coasting, the draw start and its display target, and each hand of an admitted pose as its wrist position at the pose's capture time. Positions SHALL be integer micrometres in the panel frame. The host SHALL refuse a page record whose position is on a timing kind, missing from a wrist kind, not finite, or beyond 100 m.

#### Scenario: A drawn hand

- **WHEN** a traced draw shows a hand whose wrist is at -0.0425, -0.0071 and 0.31 m
- **THEN** the export holds a drawn wrist record with that draw's ID, the hand's ID, the draw start, the display target and -42500, -7100 and 310000 µm

#### Scenario: An admitted pose

- **WHEN** the page admits a pose holding a tracked hand
- **THEN** the export holds a tracker wrist record with the pose's sequence, the hand's ID and the pose's capture time on the host clock

#### Scenario: A malformed page record

- **WHEN** a page record carries a position on a timing kind, no position on a wrist kind, a value that is not finite, or a position beyond 100 m
- **THEN** the host records nothing for it

#### Scenario: A host that records no wrist

- **WHEN** the page sends a wrist record to a host built before wrist records
- **THEN** the host ignores it and records the page's timing records as before
