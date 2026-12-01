## ADDED Requirements

### Requirement: Packager setup checklist

When a packager reports its prerequisites as a list of steps, Setup SHALL open a checklist showing each step's state. A missing step the packager can install SHALL offer Install, enabled only after its license checkbox is ticked, and SHALL run as a cancellable job whose progress opens at once. Build SHALL replace Setup once every step is ready.

#### Scenario: Installing one prerequisite

- **WHEN** a missing step is installable and its license checkbox is ticked
- **THEN** Install runs that step as a job, and the checklist returns with the step ready when the job ends

#### Scenario: All prerequisites ready

- **WHEN** every step of the packager's checklist is ready
- **THEN** the Build tab shows Build instead of Setup

### Requirement: Locked surfaces while components are pending

While application components need a rebuild, Publish and Build SHALL stay visible and show "Locked until rebuild." in place of their content, with a Rebuild toast, instead of an error message.

#### Scenario: Plugin changed

- **WHEN** application components need a rebuild and Build is selected
- **THEN** Build shows "Locked until rebuild." and a toast offers Rebuild

## MODIFIED Requirements

### Requirement: Maintenance progress dialog actions

Job progress dialogs SHALL NOT offer View job and SHALL close through the corner X, which only hides the dialog while its job keeps running. While a job runs the only action SHALL be Cancel, shown from the first frame. When a finished job needs a restart that was not performed automatically, the action SHALL be Restart; after a failure Retry SHALL be offered where recovery applies.

#### Scenario: Update needs a restart

- **WHEN** an Update finishes, reports that a restart is needed and the panel did not restart automatically
- **THEN** the dialog shows Restart, the corner X and the Autoclose toggle

#### Scenario: Closing a running job

- **WHEN** a job is running and its dialog's corner X is pressed
- **THEN** the dialog closes and the job keeps running in Jobs
