## ADDED Requirements

### Requirement: A stray error does not end the panel

When panel or plugin code throws an error that nothing catches, or rejects a promise that nothing handles, the panel worker or front SHALL write the error with its stack to the panel log and keep serving. Open pages SHALL keep their session and running jobs SHALL continue. When the worker still exits unexpectedly, the panel log SHALL hold what it printed to its error output and its exit code or signal.

#### Scenario: Plugin code throws during a package build

- **WHEN** a packager's build throws from a timer callback and leaves a rejected promise unhandled, then finishes
- **THEN** the build ends done, the panel answers from the same instance that started it, and the panel log holds both errors with their stacks

#### Scenario: A stray error inside a package target

- **WHEN** the stray error is raised from a callback the package target started
- **THEN** the log line is written outside the target's file boundary and does not fail the build

#### Scenario: The worker exits

- **WHEN** the panel worker prints to its error output and exits with code 3 while a page is open
- **THEN** the panel log holds the printed line, and the front reports `The panel worker exited unexpectedly (3)` and closes as before
