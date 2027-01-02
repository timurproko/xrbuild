## ADDED Requirements

### Requirement: Recorder video clip size

The Recorder video test SHALL compare each clip's coded size with the page the native host presents, as the host's log
names it: the whole page in 2D and its left half, one eye, in 3D. The size the app draws at SHALL NOT be the expected
size, and the page rate line SHALL give both. The log SHALL count its steps against their real total.

#### Scenario: A scaled stereo display
- **WHEN** the app draws each eye at 720x810 on a display whose host page is 1920x1080 in 2D and 3840x1080 in 3D
- **THEN** a 2D clip coded 1920x1080 and a 3D clip coded 1920x1080 pass the size check, and the page rate line gives the picture 1920x1080 and the size drawn

#### Scenario: A clip with both eyes
- **WHEN** a 3D clip is coded 3840x1080 on that display
- **THEN** its size check fails, naming the display's 1920x1080

#### Scenario: Step total
- **WHEN** the Recorder video test runs all its steps
- **THEN** each step line reads its number of the run's whole step count
