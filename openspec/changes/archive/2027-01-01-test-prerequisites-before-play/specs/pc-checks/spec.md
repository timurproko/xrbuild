## MODIFIED Requirements

### Requirement: Headset Debug Tests bound total wearer time

A complete headset Debug Test, including All steps, SHALL require at most five minutes worn in one block. The test SHALL identify when the headset is needed and when to take it off. Off-head work SHALL NOT report idle or stale data as XR frame timings. Only explicit VR observations MAY switch to VR, and the test SHALL return to MR before asking an observation question.

#### Scenario: Preparation and multiple steps
- **WHEN** a headset check prepares or completes another step after its first wearer instruction
- **THEN** preparation before that instruction is off-head, all wearer steps share one deadline, and expiry says to take off the headset without passing unfinished observations

#### Scenario: Embedded Headset package
- **WHEN** All steps runs
- **THEN** its Headset setup, test package and install rows were ready under Prerequisites before Play, and it groups the library and Wi-Fi-off MR observations within two minutes worn, then asks the user to take off the headset for the 3-minute server check
- **AND** a page response confirms only that the server answered then, not that XR ran continuously; no response leaves off-head persistence unconfirmed

### Requirement: Failed headset package jobs retain diagnostics

A failed embedded headset package build under Prerequisites SHALL record its final state, error and every job output line in its job's log, with private details redacted, and show its reason on its row. A refused request SHALL record its status and error.

#### Scenario: Package job fails
- **WHEN** the embedded headset package job fails
- **THEN** the job's log retains all of its output lines with private details redacted, and the Test app package row shows the reason with Retry

#### Scenario: Package request is refused
- **WHEN** the package request is refused before a job starts
- **THEN** the job's log retains the redacted refusal status and error

## ADDED Requirements

### Requirement: Debug Tests take at most five minutes from Play

Each Debug Test's All steps SHALL take at most five minutes from Play to its result with its Prerequisites ready, and its declared waits SHALL add up to at most five minutes. A test still over the limit SHALL be listed with the split that brings it under, and SHALL leave the list once it fits.

#### Scenario: A longer wait
- **WHEN** a test's declared waits add up to more than five minutes and it is not listed with its split
- **THEN** the pc-checks tests fail and name the test and its waits

#### Scenario: A listed test fits
- **WHEN** a test listed as over the limit expects five minutes or less
- **THEN** the pc-checks tests fail and say to take it off the list

### Requirement: The embedded package check shows why its server stopped

The Embedded Headset package check SHALL open the test app Prerequisites installed, after checking its version, and keep it. During the off-head wait it SHALL read the page every 30 seconds and log the first miss with its time. It SHALL log the Wi-Fi state before the reopen and restore it. When the page does not answer, it SHALL save the Quest's adb forwards, the app's services, the listening ports, its logs since the wait began, and whether the app's browser task was still open.

#### Scenario: The server stops during the wait
- **WHEN** the page stops answering 90 seconds into the wait
- **THEN** the log names the first miss at 90 seconds, and the result saves the evidence and whether the browser task was still open

#### Scenario: The embedded server stops
- **WHEN** the embedded server's stop closes its socket
- **THEN** the Quest's log names who stopped it
