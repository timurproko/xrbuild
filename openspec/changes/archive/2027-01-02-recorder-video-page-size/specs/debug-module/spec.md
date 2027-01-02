## ADDED Requirements

### Requirement: A repeated cause is said once

A failed Debug Test's reason SHALL say once a cause its check finds in several parts of one subject, naming each part,
and Output SHALL list each fault it stands for. The test window SHALL show the whole reason.

#### Scenario: One cause for several clips
- **WHEN** the Recorder video test finds the same wrong size in its h264 2D, h264 3D, resize and app-end clips and another cause in the app-end clip
- **THEN** the reason reads `Video h264 2D, h264 3D, resize, app end: <the size cause>` followed by the other cause as its own sentence
- **AND** Output has one line for each of the five faults

#### Scenario: Causes of different subjects
- **WHEN** a check finds faults whose subjects differ, such as `Stays Connected while plugged in: no.` and `Asleep only when asleep: no.`
- **THEN** the reason keeps each as it is
