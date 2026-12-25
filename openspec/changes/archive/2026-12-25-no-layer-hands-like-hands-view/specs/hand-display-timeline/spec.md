## ADDED Requirements

### Requirement: The recorded sample target is the time the draw sampled at

A traced draw's requested sample target SHALL be the page time its hands were sampled at: the draw time with no correction stage, and the display time with one.

#### Scenario: A traced draw without a correction layer

- **WHEN** a draw starts at page time T with the display lead at 69 ms and no correction layer
- **THEN** its sample target is T on the host clock and not T plus 69 ms

#### Scenario: A traced draw with a correction layer

- **WHEN** a draw starts at page time T with the display lead at 69 ms and a correction layer on
- **THEN** its sample target is T plus 69 ms on the host clock

### Requirement: Moving wrist jitter without a correction layer stays at the Hands view level

With no correction layer the drawn wrist's jitter while the hand moves faster than 0.3 m/s SHALL be no more than the Hands view path's, which samples at the draw time with the default lead, in a replay of a recorded hand.

#### Scenario: Replay of the recorded rig hand

- **WHEN** the recording is replayed through the app's no-layer sampling and through sampling at the draw time plus a 69 ms lead
- **THEN** the no-layer wrist's moving jitter is under 3.5 mm and under three quarters of the measured-lead path's
