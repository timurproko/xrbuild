## ADDED Requirements

### Requirement: MR Environment test

Debug Tests Headset SHALL offer MR Environment: Brightness and Tint. It SHALL compare the room as it is with Brightness 50 %
and Tint 50 %, read the p95 GPU time of each from the Quest, ask once whether the room is darker and tinted, and report a
cost above 0.2 ms as a fault.

#### Scenario: Cost within the bar

- **WHEN** the look costs at most 0.2 ms more p95 GPU time
- **THEN** the test passes once the room is confirmed darker and tinted

#### Scenario: No reading

- **WHEN** the profiler gives fewer than five traces
- **THEN** the test reports the cost as missing
