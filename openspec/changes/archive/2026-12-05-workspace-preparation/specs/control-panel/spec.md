## ADDED Requirements

### Requirement: One preparation list decides readiness

Every kind of state the panel prepares SHALL be an entry in one ordered list with a readiness check and a prepare step. The Rebuild needed notice, Rebuild, and the checks before Run and Build SHALL use only this list: Rebuild SHALL prepare every entry that is not ready, in order, and Run and Build SHALL refuse with the reason of the first entry they need but cannot prepare.

#### Scenario: One kind is not ready
- **WHEN** the workspace packages no longer match the lockfile and every other entry is ready
- **THEN** the panel reports Rebuild needed naming the workspace packages, and Rebuild installs them

#### Scenario: Build with an unprepared entry
- **WHEN** Build is pressed while an entry it needs is not ready and only Rebuild can prepare it
- **THEN** Build refuses before starting the package job and names the entry and how to prepare it

#### Scenario: Run prepares what it may
- **WHEN** Run is pressed while the native host output is missing
- **THEN** one Run job compiles the host and selected plugins first and then launches the app
