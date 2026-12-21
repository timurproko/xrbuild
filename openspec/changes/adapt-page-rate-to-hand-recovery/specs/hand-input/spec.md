## MODIFIED Requirements

### Requirement: Page frame rate yields to tracking

The native host SHALL try a lower page limit only for sustained, busy inference below 45 Hz on a running input, using measured page cadence and the 60, 45, 30, 20 fps ladder. It SHALL retain a cut only for meaningful hand timing benefit, prefer more visual frames at equivalent hand timing, log changes and keep presenting every vsync with current eye poses.

#### Scenario: Heavy page slows the tracker
- **WHEN** tracking runs at 27 Hz with 30 ms inference at 60 fps for a sustained interval
- **THEN** the host tries 45 fps and only keeps a lower limit if it improves hand timing

#### Scenario: Slow but live
- **WHEN** a tracker delivers 8 results per second at 120 ms each with a fast page
- **THEN** the host tries a lower limit, while a stalled or 1 Hz tracker does not trigger a cut

#### Scenario: Two inputs
- **WHEN** one input is busy at 27 Hz and another is healthy at 30 Hz
- **THEN** the busy input can trigger a trial on its own and the comparison considers both inputs

#### Scenario: Idle GPU
- **WHEN** tracking runs at 57-62 Hz with 8 ms inference
- **THEN** the page stays at 60 fps and nothing is logged

#### Scenario: Camera limited, not GPU limited
- **WHEN** a 30 fps camera gives 30 Hz tracking with 8 ms inference
- **THEN** the page rate does not change

#### Scenario: Busy green tracking
- **WHEN** a page draws at 60 fps and tracking is steady at 45 or 49 Hz with inference taking more than 10 ms
- **THEN** no reduction starts, including after an isolated dip

#### Scenario: No effective reduction
- **WHEN** the page already draws at or below 20 fps, no fresh page rate is available or a provider has failed
- **THEN** that condition does not initiate a reduction

#### Scenario: Page is slower than its limit
- **WHEN** the page draws 32 fps against a 60 fps limit under sustained tracking pressure
- **THEN** the first trial skips 45 fps and tests 30 fps, restoring the prior limit if hand timing does not improve

#### Scenario: Green tracking is unreachable
- **WHEN** lower limits improve sustained hand timing but none reaches green
- **THEN** the host favors the best measured hand timing, keeping the 20 fps fallback if it helps and undoing a reduction that does not

### Requirement: Page frame rate recovers when the tracker has headroom

The host SHALL probe one higher level after sustained recovery without a fixed inference-duration ceiling, undo harmful probes promptly, and back off repeated failures. With no inference results for 3 s it SHALL return to 60 fps.

#### Scenario: Load goes away
- **WHEN** inference falls to 8 ms after a step down and tracking recovers
- **THEN** the page limit rises one level at a time back to 60 fps if tracking holds

#### Scenario: Tracker gone
- **WHEN** a lowered page rate is in force and the tracker stops delivering results for 3 s
- **THEN** the page rate returns to 60 fps

#### Scenario: Green with longer inferences
- **WHEN** a previously overloaded tracker recovers to a steady 59 Hz at 13.5 ms per inference
- **THEN** the host retries higher limits up to 60 fps without waiting for the mean to drop to 10 ms

#### Scenario: Higher limit hurts hands
- **WHEN** a recovery probe causes sustained tracking deterioration
- **THEN** the previous useful limit returns and repeated failures increase the interval between probes

### Requirement: The frame-rate governor can be turned off

The host SHALL leave the page at its configured rate and SHALL NOT request timing for the governor when off. At launch `--frame-governor` wins over `frameGovernor` in the config or its `plugins.desktop` block. A live desktop override SHALL apply only to that run and reset governor history without restarting the page, providers or opt-in timeline.

#### Scenario: Governor off
- **WHEN** the host starts with `--frame-governor=off` and tracking is slow
- **THEN** the page stays at 60 fps and the Session card shows the governor as off

#### Scenario: Governor off beside the hand timeline
- **WHEN** the host starts with the governor off and the hand timeline opted in
- **THEN** the timeline still receives timing and the page rate is not changed

#### Scenario: Packaged app
- **WHEN** the saved setting is off and the app is built or exported with any display
- **THEN** the packaged host config keeps `frameGovernor: false`

#### Scenario: Turn Adaptive FPS off
- **WHEN** the person turns Adaptive FPS off in Render for an idle desktop app
- **THEN** the app's saved `general.frameGovernor` is false and its next run starts with the governor off

#### Scenario: Turn off and back on while running
- **WHEN** a managed desktop host receives Off while capped and subsequently On
- **THEN** Off immediately restores the normal 60 fps limit and On uses fresh timings, including when launched Off
