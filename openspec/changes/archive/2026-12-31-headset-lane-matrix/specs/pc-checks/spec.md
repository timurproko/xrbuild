## ADDED Requirements

### Requirement: The headset VR and MR test measures every lane in one log

Check 17, `mode`, SHALL offer one step per Cable or Wi-Fi, XR Build Dev or manual Meta Browser, and Dev server or Built lane, plus a Native VR reference step. Each lane SHALL switch VR to MR and back by itself, restore the Run settings, and log frame-time percentiles, missed frames and refresh rate.

#### Scenario: The cable XR Build Dev Dev server lane starts in saved MR
- **WHEN** that lane runs
- **THEN** it runs once from saved VR and once from saved MR

#### Scenario: A lane cannot run
- **WHEN** the Quest is not reachable over a link or XR Build Dev is not installed
- **THEN** the log names the lane and why it was skipped, and the test is not recorded as complete

#### Scenario: A lane needs a press in the headset
- **WHEN** the manual Meta Browser entry waits for Enter
- **THEN** the dialog says to press Enter in Meta Browser on the headset

#### Scenario: Native VR is compared
- **WHEN** the Native VR reference step runs in the same log
- **THEN** each measured lane's VR and MR readings are given as differences from the native VR readings
