## ADDED Requirements

### Requirement: Restart and Quit protect publication jobs

Restart and Quit SHALL refuse while a publication job is queued or running, including after reading the request body and when confirmation is present. A refusal SHALL leave the job and panel running. After accepting Restart or Quit, the panel SHALL refuse new publication jobs until shutdown.

#### Scenario: Confirmed shutdown during publication
- **WHEN** a publication job is queued or running and the person requests Restart or Quit with confirmation
- **THEN** the panel asks them to wait for publication to finish and neither shuts down nor cancels the job

#### Scenario: A publication starts while the request body is being read
- **WHEN** a publication becomes active between the start of reading a Restart or Quit request and its admission decision
- **THEN** the panel refuses that shutdown and leaves the publication active

#### Scenario: Publication arrives after shutdown is accepted
- **WHEN** a publication reaches job admission after the panel has accepted Restart or Quit
- **THEN** the panel refuses the new publication without starting a job

#### Scenario: Status-bar Restart while publishing
- **WHEN** the panel offers Restart in the status bar during an active publication
- **THEN** the control remains visible but unavailable with a publication-specific reason
- **AND** when the last active publication ends, normal Restart and Quit behavior resumes
