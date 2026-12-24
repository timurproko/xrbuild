## ADDED Requirements

### Requirement: A check records only once hand tracking runs

After a check starts the app, it SHALL wait up to 6 minutes for the run's hand tracking to run before it records, keeping the app open and logging each new status the hand tracker reports. It SHALL stop with the tracker's reason when hand tracking needs setup or fails. A check that records the hand timeline SHALL restart the app once when hand tracking ran 15 s or more after the app started.

#### Scenario: Hand models still building

- **GIVEN** the hand tracker reports that it is preparing its hand models on a first start
- **WHEN** a check has started the app
- **THEN** the check keeps the app open, logs the tracker's status once per new wording and records only after hand tracking runs

#### Scenario: Hand tracking fails

- **WHEN** the hand tracker reports that it needs setup or failed while the check waits
- **THEN** the check stops and its log gives the tracker's reason

#### Scenario: Late hand tracking with the hand timeline

- **GIVEN** a check that records the 60-second hand timeline
- **WHEN** hand tracking ran 15 s or more after the app started
- **THEN** the check restarts the app once and records from the new start, and a check without the hand timeline does not restart

#### Scenario: App without hand input

- **WHEN** the app's run has no hand input
- **THEN** the check records at once

#### Scenario: Hand tracking stops during a recording

- **WHEN** hand tracking does not run in a second of a recording
- **THEN** that second's sample in the log names the tracker's status
