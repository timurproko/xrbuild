## ADDED Requirements

### Requirement: The headset VR and MR test measures every lane in one log

Check 17, `mode`, SHALL offer one step per lane of Cable or Wi-Fi, XR Build Dev or manual Meta Browser, and Dev server or Built, then a Native VR reference step. Each lane SHALL start in saved VR, switch to MR and back by itself, and write the Run settings back afterwards; the cable XR Build Dev Dev server lane SHALL also start in saved MR. One log SHALL record each lane's switch times, frame-time percentiles and missed frames over every drawn XR frame, refresh rate and difference from native VR.

#### Scenario: A lane cannot run
- **WHEN** the Quest is not reachable over a link or XR Build Dev is not installed
- **THEN** the log names the lane and why it was skipped, and the test is not recorded as complete

#### Scenario: A lane needs a press in the headset
- **WHEN** the manual Meta Browser entry waits for Enter
- **THEN** the dialog says to press Enter in Meta Browser on the headset

#### Scenario: Native VR is compared
- **WHEN** the Native VR reference step runs in the same log
- **THEN** each measured lane's VR and MR readings are given as differences from the native VR readings
