## ADDED Requirements

### Requirement: The governor has a render target, a tracking target and a rate step

The host SHALL take a render target (`frameGovernorMinFps`, 20 to 60, default 30 fps), a tracking target (`frameGovernorTargetHz`, 20 to 60, default 45 Hz) and a rate step (`frameGovernorStepFps`, 5 to 15, default 15 fps) from its config's top level or `plugins.desktop` block, which wins. Its ladder SHALL run from 60 fps down by the step while above the render target, then the render target. A live desktop change SHALL last for that run and restart the governor at 60 fps.

#### Scenario: Default render target
- **WHEN** no tuning is set and a busy tracker stays below 45 Hz while each cut helps it
- **THEN** the page limit goes from 60 to 45 to 30 fps and stops at 30 fps

#### Scenario: Render target on a rung
- **WHEN** the render target is 45 fps and tracking stays slow
- **THEN** the page limit only moves between 60 and 45 fps

#### Scenario: Render target between rungs
- **WHEN** the render target is 40 fps and tracking stays slow
- **THEN** the page limit goes from 60 to 45 to 40 fps and stops at 40 fps

#### Scenario: A smaller rate step cuts gently
- **WHEN** the rate step is 5 fps, the render target is 45 fps and each cut helps a slow tracker
- **THEN** the page limit goes from 60 to 55 to 50 to 45 fps, where the default step goes from 60 straight to 45 fps

#### Scenario: A lower tracking target keeps frames
- **WHEN** the tracking target is 30 Hz and a busy tracker runs at 31 Hz
- **THEN** no reduction starts

#### Scenario: A higher tracking target keeps tracking readier
- **WHEN** the tracking target is 60 Hz, a busy tracker runs at 50 Hz at 60 fps and reaches 62 Hz at 45 fps
- **THEN** the host cuts to 45 fps and keeps it

#### Scenario: Values outside the range or of the wrong type
- **WHEN** the config holds a value outside its range, or a value that is not a number
- **THEN** the host holds a number to the range, rounding a fraction, and uses the default in place of anything else

#### Scenario: Live change during a run
- **WHEN** the panel sends a new render target, tracking target and rate step to a managed desktop host
- **THEN** the host applies them at 60 fps with fresh timing and reports all three beside the governor state, and sending the same values again changes nothing

## MODIFIED Requirements

### Requirement: Page frame rate yields to tracking

The native host SHALL try a lower page limit only for sustained, busy inference below the tracking target on a running input, using measured page cadence and its ladder down to the render target. It SHALL retain a cut only for meaningful hand timing benefit, prefer more visual frames at equivalent hand timing, log changes and keep presenting every vsync with current eye poses.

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
- **WHEN** a page draws at 60 fps and tracking is steady at 45 or 49 Hz with inference taking more than 10 ms, under the default 45 Hz tracking target
- **THEN** no reduction starts, including after an isolated dip

#### Scenario: No effective reduction
- **WHEN** the page already draws at or below the render target, no fresh page rate is available or a provider has failed
- **THEN** that condition does not initiate a reduction

#### Scenario: Page is slower than its limit
- **WHEN** the page draws 32 fps against a 60 fps limit under sustained tracking pressure
- **THEN** the first trial skips 45 fps and tests 30 fps, restoring the prior limit if hand timing does not improve

#### Scenario: Green tracking is unreachable
- **WHEN** lower limits improve sustained hand timing but none reaches the tracking target
- **THEN** the host favors the best measured hand timing, keeping the render target if it helps and undoing a reduction that does not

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
- **THEN** the packaged host config keeps `frameGovernor: false`, and keeps the saved render target, tracking target and rate step

#### Scenario: Turn Adaptive FPS off
- **WHEN** the person turns Sync render with tracking, formerly Adaptive FPS, off in Render for an idle desktop app
- **THEN** the app's saved `general.frameGovernor` is false and its next run starts with the governor off

#### Scenario: Turn off and back on while running
- **WHEN** a managed desktop host receives Off while capped and subsequently On
- **THEN** Off immediately restores the normal 60 fps limit and On uses fresh timings, including when launched Off
