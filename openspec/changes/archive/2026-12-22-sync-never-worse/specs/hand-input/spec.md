## MODIFIED Requirements

### Requirement: Page frame rate yields to tracking

The native host SHALL try a lower page limit only for sustained, busy inference below the tracking target on a running input, using measured page cadence and its ladder down to the render target. It SHALL judge a cut on a 3 s window, retain it only for meaningful hand timing benefit that stays at or above the input's baseline tracking fps, prefer more visual frames at equivalent hand timing, log changes and keep presenting every vsync with current eye poses.

#### Scenario: Heavy page slows the tracker
- **WHEN** tracking runs at 27 fps with 30 ms inference at 60 fps for a sustained interval
- **THEN** the host tries 45 fps and only keeps a lower limit if it improves hand timing

#### Scenario: Slow but live
- **WHEN** a tracker delivers 8 results per second at 120 ms each with a fast page
- **THEN** the host tries a lower limit, while a stalled or 1 fps tracker does not trigger a cut

#### Scenario: Two inputs
- **WHEN** one input is busy at 27 fps and another is healthy at 30 fps
- **THEN** the busy input can trigger a trial on its own and the comparison considers both inputs

#### Scenario: Idle GPU
- **WHEN** tracking runs at 57-62 fps with 8 ms inference
- **THEN** the page stays at 60 fps and nothing is logged

#### Scenario: Camera limited, not GPU limited
- **WHEN** a 30 fps camera gives 30 fps tracking with 8 ms inference
- **THEN** the page rate does not change

#### Scenario: Busy green tracking
- **WHEN** a page draws at 60 fps and tracking is steady at 45 or 49 fps with inference taking more than 10 ms, under the default 45 fps tracking target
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

#### Scenario: Baseline before the first cut
- **WHEN** tracking is busy and below the target from the start of a run
- **THEN** the host first measures the input's tracking fps over a clean 3 s window at the full page rate, and only then tries a cut

#### Scenario: Cut ends below the baseline
- **WHEN** a trial cut's 3 s window ends more than 1 fps below the baseline
- **THEN** the host restores the previous limit even if a shorter reading looked better

### Requirement: The governor has a render target, a tracking target and a rate step

The host SHALL take a render target (`frameGovernorMinFps`, 20 to 60, default 30), a tracking target (`frameGovernorTargetHz`, 20 to 60, default 45) and a rate step (`frameGovernorStepFps`, 5 to 15, default 15) from its config's top level or `plugins.desktop` block, which wins. A target above 58 SHALL count as reached at 58 fps. The ladder SHALL step down from 60 fps by the step, ending at the render target. A live desktop change SHALL last for that run and restart at 60 fps.

#### Scenario: Default render target
- **WHEN** no tuning is set and a busy tracker stays below 45 fps while each cut helps it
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
- **WHEN** the tracking target is 30 fps and a busy tracker runs at 31 fps
- **THEN** no reduction starts

#### Scenario: A higher tracking target keeps tracking readier
- **WHEN** the tracking target is 55 fps, a busy tracker runs at 50 fps at 60 fps and reaches 58 fps at 45 fps
- **THEN** the host cuts to 45 fps and keeps it

#### Scenario: A target of 60 is reached at 58
- **WHEN** the tracking target is 60 fps and a busy tracker runs steadily at 59 fps
- **THEN** no reduction starts

#### Scenario: Values outside the range or of the wrong type
- **WHEN** the config holds a value outside its range, or a value that is not a number
- **THEN** the host holds a number to the range, rounding a fraction, and uses the default in place of anything else

#### Scenario: Live change during a run
- **WHEN** the panel sends a new render target, tracking target and rate step to a managed desktop host
- **THEN** the host applies them at 60 fps with fresh timing and reports all three beside the governor state, and sending the same values again changes nothing

### Requirement: Page frames start in step with tracking passes

A host with Sync render with tracking on and a hand input SHALL issue the page's frames itself, on a clock at the page limit. Once a live input (a pass within 250 ms) has been busy below the tracking target for 1.5 s, the clock has run 3 s and the governor has had its first chance to cut, it SHALL start one frame per published hand frame, no closer than the page limit and no later than the render target allows. The governor SHALL hold cuts in the first window.

#### Scenario: Starved tracker
- **WHEN** a busy tracker runs at 33 fps below a 45 fps target, the page limit is 60 fps and the governor has made no cut
- **THEN** after the clock's 3 s reading and the governor's first chance, page frames start when each hand frame is published

#### Scenario: Frame starts at publication
- **WHEN** a tracking pass ends and its hand frame is published after the timing event
- **THEN** the page frame starts at the publication, or 8 ms after the timing event if no pose follows

#### Scenario: Green tracker
- **WHEN** tracking is at or above the target
- **THEN** page frames stay on the clock

#### Scenario: Switch off or no hand input
- **WHEN** the host starts with the switch off, or with no hand input
- **THEN** the browser keeps its own frame timer

### Requirement: Following a tracker is a trial

The host SHALL judge one frame per hand frame over 3 s and keep it only with a 3 fps gain over the clock or at the tracking target (58 fps at most), never below the baseline. Otherwise it SHALL return to the clock and retry after a backoff of 6 seconds doubling to 60. It SHALL recheck a kept mode against the clock every 15 s and return to the clock after five seconds at 58 fps or more. The host log SHALL give page frames, passes and mean pass time every five seconds.

#### Scenario: No gain
- **WHEN** one frame per hand frame leaves a 33 fps tracker under 36 fps after three seconds
- **THEN** the host returns to the clock and waits at least 6 seconds before trying again

#### Scenario: Following below the baseline
- **WHEN** one frame per hand frame gives 3 fps more than the clock but ends 2 fps below the baseline
- **THEN** the host returns to the clock

#### Scenario: Switch off at launch or no tracker
- **WHEN** the host starts with the switch off, or with no tracker
- **THEN** the page keeps its previous pacing

#### Scenario: Recheck of a kept mode
- **WHEN** following has been kept for 15 s
- **THEN** the host measures the clock for 3 s and keeps following only if it still beats the clock

### Requirement: Inputs are followed one by one

The host SHALL judge each input's passes on their own, follow the slowest starved input and start frames only at its hand frame publications.

#### Scenario: Two inputs
- **WHEN** a busy input runs at 30 fps beside a healthy 60 fps one
- **THEN** frames start only at the busy input's hand frame publications
