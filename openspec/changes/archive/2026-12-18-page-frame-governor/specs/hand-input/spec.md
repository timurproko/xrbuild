## ADDED Requirements

### Requirement: Page frame rate yields to tracking

While an input provider that reports per-frame inference timing runs, the native host SHALL lower the page's frame rate through the ladder 60, 45, 30, 20 fps when tracking stays under 55 Hz for 1 s with at least 10 results per second and inference filling at least half of each second. It SHALL never go below 20 fps and SHALL ignore tracking for 1.5 s after a change. The presenter SHALL keep presenting every vsync with current eye poses, and each change SHALL be logged.

#### Scenario: Heavy page slows the tracker
- **WHEN** tracking runs at 27 Hz with 30 ms inference at 60 fps
- **THEN** the page rate steps to 45, 30 and 20 fps about 2.5 s apart and stays at 20, with a log line for each

#### Scenario: Idle GPU
- **WHEN** tracking runs at 57-62 Hz with 8 ms inference
- **THEN** the page stays at 60 fps and nothing is logged

#### Scenario: Camera limited, not GPU limited
- **WHEN** a 30 fps camera gives 30 Hz tracking with 8 ms inference
- **THEN** the page rate does not change

### Requirement: Page frame rate recovers when the tracker has headroom

The host SHALL step the page rate back up one level after 3 s of mean inference at or under 10 ms, doubling that hold when a step down follows a step up within 15 s. With no inference results for 3 s it SHALL return to 60 fps.

#### Scenario: Load goes away

- **WHEN** inference falls to 8 ms after a step down
- **THEN** the page rate rises one level per 3 s of headroom back to 60 fps

#### Scenario: Tracker gone
- **WHEN** a lowered page rate is in force and the tracker stops delivering results for 3 s
- **THEN** the page rate returns to 60 fps

### Requirement: The frame-rate governor can be turned off

With `--frame-governor=off`, or `"frameGovernor": false` in the config file or in its `plugins.desktop` block (the desktop Run setting **Frame-rate governor**) unless the command line says otherwise, the host SHALL leave the page at its configured rate and SHALL NOT request timing from providers for the governor. Timing the opt-in hand timeline requests for itself is unchanged.

#### Scenario: Governor off
- **WHEN** the host starts with `--frame-governor=off` and tracking is slow
- **THEN** the page stays at 60 fps and the Session card shows the governor as off

#### Scenario: Governor off beside the hand timeline
- **WHEN** the host starts with the governor off and the hand timeline opted in
- **THEN** the timeline still receives timing and the page rate is not changed
