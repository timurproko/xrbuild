## ADDED Requirements

### Requirement: Input plugins may be told when a page frame's GPU work is done

The native plugin interface SHALL let an input plugin provide an optional callback that the host calls once per page frame, in frame order, when a D3D11 query placed after the frame's GPU copy reports that the copy is done. Plugins built against an earlier interface version SHALL keep loading and running unchanged.

#### Scenario: Frames finish in order
- **WHEN** three page frames are copied and the GPU finishes the first two
- **THEN** the plugin is called for frames one and two in that order and not for frame three until it finishes

#### Scenario: A plugin from before the callback
- **WHEN** a plugin built against interface 1.3 is loaded
- **THEN** it loads, runs, and costs the host no GPU query

### Requirement: A stuck page frame query never holds the tracker

The host SHALL report a frame whose query has not finished after 100 ms as timed out, and a frame it cannot read as lost. Frames behind a timed-out frame SHALL be reported next.

#### Scenario: A stuck query
- **WHEN** a frame's query is still unfinished 100 ms after the frame was queued
- **THEN** the plugin is called for that frame with a timed-out status, and frames behind it are reported next

### Requirement: No GPU query without a running input that wants the signal

The host SHALL make no GPU query while no running input provides the callback.

#### Scenario: No input provides the callback
- **WHEN** every running input leaves the callback unset
- **THEN** the host places no query after any page frame
