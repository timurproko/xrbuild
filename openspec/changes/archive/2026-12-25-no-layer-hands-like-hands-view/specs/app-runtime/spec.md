## ADDED Requirements

### Requirement: Live hands without a correction layer are sampled at the draw time

Outside WebXR and replay, with no correction stage in the hands layer chain, the runtime SHALL sample live hands at the draw's own time with the default 8 ms display lead, as the panel's Hands view does, and SHALL NOT shift the sample by the measured display lead. With a correction stage it SHALL sample at the draw time plus the display lead and give the stage that lead. Eye poses SHALL keep their display-time prediction. The runtime SHALL add no smoothing.

#### Scenario: No correction layer

- **WHEN** the display lead is 69 ms and no correction layer is on
- **THEN** a draw at page time T samples the hands at T with the default lead, not at T plus 69 ms

#### Scenario: A correction layer

- **WHEN** the display lead is 69 ms and a correction layer is on
- **THEN** a draw at page time T samples at T plus 69 ms and the stage receives the 69 ms lead
