## ADDED Requirements

### Requirement: Page frames start in step with tracking passes

A host that starts with Sync render with tracking on and a hand input selected SHALL issue the page's frames itself, on a clock at the page limit. While a live input (a pass within 250 ms) has stayed below the tracking target while busy for a second, it SHALL instead issue one frame per tracking pass, no closer than the page limit and no later than the render target allows, and the governor SHALL hold new cuts while it tries.

#### Scenario: Starved tracker
- **WHEN** a busy tracker runs at 33 Hz below a 45 Hz target and the page limit is 60 fps
- **THEN** after a second of starvation page frames start at the end of each tracking pass

#### Scenario: Green tracker
- **WHEN** tracking is at or above the target
- **THEN** page frames stay on the clock

#### Scenario: Switch off or no hand input
- **WHEN** the host starts with the switch off, or with no hand input
- **THEN** the browser keeps its own frame timer

### Requirement: Following a tracker is a trial

The host SHALL stop issuing one frame per tracking pass after three seconds without a 3 Hz gain and retry after a backoff of 6 seconds doubling to 60. It SHALL return to the clock after five seconds of tracking at 58 Hz or more. With the switch off at launch, or with no tracker, the page SHALL keep its previous pacing. The host log SHALL give page frames, tracking passes and mean pass time every five seconds.

#### Scenario: No gain
- **WHEN** one frame per tracking pass leaves a 33 Hz tracker under 36 Hz after three seconds
- **THEN** the host returns to the clock and waits at least 6 seconds before trying again

### Requirement: Inputs are followed one by one

The host SHALL judge each input's passes on their own, follow the slowest starved input and start frames only at its pass ends.

#### Scenario: Two inputs
- **WHEN** a busy input runs at 30 Hz beside a healthy 60 Hz one
- **THEN** frames start only at the busy input's pass ends
