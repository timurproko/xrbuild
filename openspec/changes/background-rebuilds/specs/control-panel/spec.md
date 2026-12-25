## ADDED Requirements

### Requirement: Stale parts rebuild in the background while the panel is idle

The control panel SHALL rebuild stale apps, core, native plugins, components and workspace packages by itself while it is idle, one background job per piece in the preparation list's order, so the work is done before a person presses Run, Build or Publish. Background jobs SHALL carry a background mark and SHALL appear in Jobs and Logs. The panel SHALL check about 2 s after the last watched file change, at panel start, when a job, run or Update ends and after a settings save.

#### Scenario: Idle panel with a stale app
- **WHEN** an app's build inputs change and nothing is running
- **THEN** a job marked as background builds it, and the app reads as current afterwards

#### Scenario: Not idle
- **WHEN** an app, Debug scene or Hands session runs or starts, a person's job runs, an Update is queued or desktop setup runs
- **THEN** no background job starts, and the check runs again when that ends

#### Scenario: Quiet gap
- **WHEN** files change repeatedly within 2 s
- **THEN** one check runs after the last change

### Requirement: Background work never blocks a person

A person's action SHALL NOT be refused or delayed by background work. The panel SHALL cancel a running background job when a person starts a job or sends a non-passive request, and SHALL reschedule the check afterwards. A cancelled background job SHALL NOT count as a failure.

#### Scenario: Person acts during a background build
- **WHEN** a person starts a job while a background job runs
- **THEN** the background job is cancelled, the person's job runs, and the keeper checks again afterwards

### Requirement: Background failures wait for new inputs

A failed background job SHALL NOT be retried until a watched input of that piece changes.

#### Scenario: Failed build
- **WHEN** a background build fails and later checks run
- **THEN** no new job starts until a file in that piece's area changes

### Requirement: Background refresh keeps edited core copies

Automatic refresh SHALL replace only core copies without changes of their own. A copy with changes SHALL stay as it is, with one log line saying so.

#### Scenario: Edited copy
- **WHEN** an app's core copy has its own changes and a background rebuild runs
- **THEN** the copy is unchanged and one line names it

### Requirement: Background rebuilds are quiet and switchable

A missing desktop prerequisite SHALL skip the native step in the background without a message. A needed panel restart SHALL use the quiet restart, at most once in two minutes. A setting SHALL turn background rebuilds off, and managed test runs SHALL default to off.

#### Scenario: No desktop toolchain
- **WHEN** the native piece is stale and the build tool is missing
- **THEN** no job and no message appear; a person's own Build still reports it

#### Scenario: Setting off
- **WHEN** the setting is off
- **THEN** no background job starts
