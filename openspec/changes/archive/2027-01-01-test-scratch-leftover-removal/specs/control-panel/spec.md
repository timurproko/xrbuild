## MODIFIED Requirements

### Requirement: Repository test and native-check scratch consumption

Repository test and disposable native-check commands SHALL use workflow-provided DELIVERY_SCRATCH unless the caller explicitly selects test storage, otherwise one documented repository fallback. They SHALL clean their owned per-run children after success, failure and graceful cancellation unless keeping output was requested, and SHALL remove old leftovers no live run uses only below the Windows fallback. Workflow task scratch SHALL remain workflow-owned.

#### Scenario: Workflow supplies task scratch
- **WHEN** a supported test or disposable native-check command starts with DELIVERY_SCRATCH set
- **THEN** its test root and default out-of-tree native output use short owned run storage below that directory, without changing its workflow task marker or adding another task manager

#### Scenario: No workflow scratch is supplied
- **WHEN** neither an explicit test-storage parent nor DELIVERY_SCRATCH is set
- **THEN** the runner uses the documented repository fallback, creates a per-run child and never invents a drive-root or home-top-level directory

#### Scenario: Run exits normally or fails
- **WHEN** its test/build child exits or graceful cancellation completes
- **THEN** the runner stops and awaits all owned children before removing its own run directory, preserves the child result and reports cleanup failures truthfully

#### Scenario: Output is kept for debugging
- **WHEN** the person explicitly requests the unified keep-output switch
- **THEN** fixture and runner cleanup retain the run output and print its location, while workflow-owned task retention remains governed by delivery

#### Scenario: A run cannot be removed
- **WHEN** a run's own removal fails because something below it is still in use
- **THEN** its ownership marker stays until everything else in it is gone, so a later run still recognizes it by its recorded processes

#### Scenario: Wrapper is killed without teardown
- **WHEN** a run cannot execute its final cleanup after a crash
- **THEN** workflow-owned task recovery stays with delivery's ownership/age policy and an explicit test-storage parent stays with its caller; only a later run below the Windows fallback removes the leftover

#### Scenario: Old leftovers in the Windows fallback
- **WHEN** a run starts below the Windows fallback and finds an earlier run of the same user whose recorded processes have exited, or a test folder made without the runner, that nothing changed within its quiet time
- **THEN** it claims each such folder by renaming it, removes it alongside its tests, prints one line with what it removed and one with what it could not, and leaves what its time did not reach for a later run

#### Scenario: A fallback leftover may still be in use
- **WHEN** a fallback folder's recorded process still runs, a running process names it on its command line, something below it changed within its quiet time, Windows refuses to rename it, it was kept on request or it belongs to another user
- **THEN** the folder stays, and links inside the fallback are never followed

#### Scenario: Durable runtime or caller folder exists
- **WHEN** scratch is selected for validation
- **THEN** production host/plugin build caches and published runtime locations remain unchanged, and the runner never recursively deletes the caller's storage parent

## ADDED Requirements

### Requirement: Browser launch removes its preview profiles

Each Browser launch SHALL start its browser with a fresh profile and remove that profile after the browser exits, once every process naming the profile has exited. A profile that still cannot be removed SHALL be named in one panel log line and removed by a later launch. A launch SHALL NOT remove a profile that a running process names or that belongs to one of this panel's running previews.

#### Scenario: A helper outlives the browser
- **WHEN** the preview browser exits while a process that names its profile still runs
- **THEN** the panel ends that process, waits for it to exit and only then removes the profile

#### Scenario: A profile cannot be removed
- **WHEN** the profile still cannot be removed after that wait
- **THEN** one panel log line names the profile folder, and the next Browser launch removes it once nothing holds it

#### Scenario: Another preview still runs
- **WHEN** a Browser launch finds old preview profiles while another preview's browser still runs
- **THEN** the running browser's profile stays, and the profiles no running process names are removed
