## ADDED Requirements

### Requirement: Stale parts rebuild in the background while the panel is idle

The control panel SHALL rebuild stale apps, core, native plugins, components and workspace packages by itself while idle, one background job per piece in preparation order, so finished work is ready at Run, Build or Publish; their own preparation covers the rest. Background jobs SHALL carry a background mark and appear in Jobs and Logs. The panel SHALL check about 2 s after the last watched file change, at panel start, when a job, run or Update ends and after a settings save.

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

A person's action SHALL NOT be refused or delayed by background work. The panel SHALL cancel a running background job when a person starts a job or sends a non-passive request, and SHALL reschedule the check afterwards; passive requests SHALL leave it running, and Cancel in Jobs SHALL cancel and hold only its own job. A cancelled background job SHALL NOT count as a failure.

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

### Requirement: Background jobs add no labels, dialogs or locks

A background job SHALL NOT show Rebuilding in the status bar, replace its items, open a dialog, count as maintenance or busy on the Apps page and project tools, or lock any control. It SHALL appear only in Jobs and Logs. The status bar's Rebuild label and rebuild dialog SHALL keep following the jobs a person started.

#### Scenario: Background build runs
- **WHEN** a background job runs and a person looks at the status bar and the Apps page
- **THEN** the status bar shows its usual items, no dialog opens, and Run, Build and Publish stay available

### Requirement: A piece still stale is not rebuilt in a loop

A piece that is still out of date after its own background job ended successfully SHALL NOT be started again until a watched input of that piece changes after that job. A job that only yielded to a person's action is not held this way.

#### Scenario: Never current after its job
- **WHEN** a background job for a piece finishes and the piece still reads as stale
- **THEN** later checks start no new job for it until a file in its area changes

### Requirement: A busy panel is checked again

A check that finds the panel busy SHALL look again shortly, so work waiting for the panel to be idle starts without a click.

#### Scenario: Busy at the check
- **WHEN** a check finds a plugin discovery or a person's request under way
- **THEN** the check repeats within seconds and starts the work once the panel is idle

### Requirement: A restart a background job needs waits for an idle panel

When a background job changes code the running panel has not loaded, the panel SHALL keep the quiet restart owed until a check finds it idle, then start it once.

#### Scenario: Busy when the job ends
- **WHEN** a person's request or plugin discovery is under way as a background job ends needing a restart
- **THEN** no restart starts yet, and the quiet restart starts at the next check that finds the panel idle

### Requirement: A cancelled background job stays cancelled

A background job a person cancels in Jobs SHALL NOT start again until a watched input of its piece changes. A background job stopped by another action of the person SHALL be tried again at the next check.

#### Scenario: Cancel in Jobs
- **WHEN** a person cancels a background build in Jobs
- **THEN** later checks start no new job for that piece until a file in its area changes
