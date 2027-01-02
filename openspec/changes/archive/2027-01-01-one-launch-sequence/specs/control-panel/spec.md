## ADDED Requirements

### Requirement: One launch at a time, locked at the door

A Play press on Browser, Desktop or Headset SHALL take the launch lock before run settings or screens are read. A press while a launch holds the lock SHALL be answered at once with the reason `launch-in-progress`, start nothing and show no dialog. The one exception is the same Play repeated while its launch waits in the job queue, which attaches to that job.

#### Scenario: A double click on Play
- **WHEN** Play is pressed twice 60 to 150 ms apart while admission is still reading screens
- **THEN** one app launches, the page sends one request and no dialog appears

#### Scenario: The same Play repeated while its launch waits in the job queue
- **WHEN** the same Play (same app, platform and options) is pressed again while its launch waits in the job queue
- **THEN** the press attaches to that job without reading settings, and a press with other options is refused with `launch-in-progress`; options are compared as the request states them, except the Desktop eye marker, which counts only as admitted, and a Headset Play that names an attempt is one-use, so it is never attached as a repeat

#### Scenario: A refused launch is pressed again
- **WHEN** a launch is refused before it acquired anything, or is stopped and its cleanup was shown complete
- **THEN** the lock is free at once and the next press starts a launch

### Requirement: Stop ends a launch at any step

Stop SHALL end a launch during admission, the job queue, the Dev server wait and the browser window or host wait, and free the lock once the work the launch started and the run's shutdown have ended. A process Stop could not show ended SHALL make Stop fail and name it; a refusal that acquired nothing, or a cleanup shown complete, leaves Play ready at once.

#### Scenario: Stop during admission
- **WHEN** Stop is pressed while the press is still in admission
- **THEN** Stop answers, the app never opens and the press ends as stopped

#### Scenario: Stop before the press reaches its door
- **WHEN** Stop is pressed after a Play request reached the panel but before it took the lock
- **THEN** that request starts nothing and ends as stopped

#### Scenario: A process that could not be shown ended
- **WHEN** Stop ends a launch but a Dev server, browser or mesh process could not be shown ended
- **THEN** Stop fails naming it; a Dev server failure from an earlier retirement is reported by one later Stop and not repeated, and a launch whose cleanup is unconfirmed is not promised a clean retry

#### Scenario: Stop during a wait for the window
- **WHEN** Stop is pressed while the browser window is being waited for
- **THEN** the browser is ended and the run reads idle

### Requirement: A failed launch writes one log line

A failed launch SHALL write one panel log line naming the app, platform, failing step, the time in each step and the failing step's evidence. A stopped launch is not a failure.

#### Scenario: A launch whose browser window never appears
- **WHEN** the browser window does not appear
- **THEN** one line names Browser, the app, the step, each step's milliseconds and the reason

### Requirement: Stop's reach and the run bar

Stop SHALL cancel a Play that has not reached its door and SHALL NOT cancel a build the launch did not start. Cancel in Jobs on a launch job SHALL do the same.

#### Scenario: A build the launch did not start
- **WHEN** Stop is pressed while a build the launch only joined is running
- **THEN** that build keeps running and the launch ends as stopped

### Requirement: The run bar and a stopped launch

The run bar's Stop control SHALL keep the rules it has on main (disabled while the bar reads Launching except where the runner already started, as Headset and a Desktop host that is running before its caption changes do); Stop by request and Cancel in Jobs SHALL end a launch at any step whatever the bar shows. A stopped launch SHALL show no dialog and SHALL say "The launch was stopped" on every platform.

#### Scenario: A stopped launch
- **WHEN** a launch is stopped on any platform
- **THEN** no dialog appears and the reason reads "The launch was stopped"
