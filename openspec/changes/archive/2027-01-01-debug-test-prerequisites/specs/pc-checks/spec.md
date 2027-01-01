## MODIFIED Requirements

### Requirement: Headset Debug Tests bound total wearer time

A complete headset Debug Test, including All steps, SHALL require at most five minutes worn in one block. The test SHALL identify when the headset is needed and when to take it off. Off-head work SHALL NOT report idle or stale data as XR frame timings. Only explicit VR observations MAY switch to VR, and the test SHALL return to MR before asking an observation question.

#### Scenario: Preparation and multiple steps
- **WHEN** a headset check prepares or completes another step after its first wearer instruction
- **THEN** preparation before that instruction is off-head, all wearer steps share one deadline, and expiry says to take off the headset without passing unfinished observations

#### Scenario: Embedded Headset package
- **WHEN** All steps runs
- **THEN** its Headset setup rows were ready under Prerequisites before Play, and it groups the library and Wi-Fi-off MR observations within two minutes worn, then asks the user to take off the headset for the ten-minute server check
- **AND** a page response confirms only that the server answered then, not that XR ran continuously; no response leaves off-head persistence unconfirmed
