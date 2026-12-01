# Spec Delta

## ADDED Requirements

### Requirement: Shortcut conflict dialog matches maintenance progress

The shortcut's occupied-port dialog SHALL use the maintenance spinner, title and subtitle, a borderless themed log with an accessible top-right copy icon, and a single right-aligned row containing Keep it running then primary Stop and switch. It SHALL omit visible Core and Startup log path lines without changing switching consent or copied diagnostic content.

#### Scenario: Another program holds the port

- **WHEN** shortcut startup asks permission to stop another port holder
- **THEN** the dialog has the shared log/copy treatment and the two actions remain on one row, including a narrow browser viewport

### Requirement: Port switching omits the setup continuation hint

After Stop and switch is chosen, startup SHALL NOT show "You can close this tab; setup keeps running. Reopen the shortcut to return." during that switch.

#### Scenario: Confirmed switch is in progress

- **WHEN** Stop and switch is chosen and startup is still stopping the holder or starting the selected panel
- **THEN** no setup-continuation hint appears, including after reloading the progress page

### Requirement: Maintenance cancellation stops owned work safely

Updating and Rebuilding SHALL show Cancel opposite Autoclose from dialog open, disabled until cancellation is available. Clicking it SHALL only disable it, retaining the header and label until closure. Cancel SHALL stop owned work, prevent later steps, preserve safe retry and end the job as cancelled, not failed. Repeated actions SHALL share the pending operation without opening a follow-up phase. Unrelated processes and panel activation SHALL remain untouched.

#### Scenario: Cancel during fast-forward

- **WHEN** Cancel is chosen during Update's Pull step
- **THEN** the running Git process tree stops, no later repository or build step starts, and any interrupted source checkout retains its recovery journal and user data for retry

#### Scenario: Cancel during a build or dependency setup

- **WHEN** Cancel is chosen while a rebuild or package-manager command runs
- **THEN** that command and its descendants stop, owned cleanup completes, unfinished work remains retryable, and the modal closes with a cancelled result

#### Scenario: Prerequisite check is still pending

- **WHEN** a maintenance dialog first opens before the job has been admitted
- **THEN** Cancel is visible and disabled in its final footer position, enabling without a layout shift when the job can be cancelled

#### Scenario: Repeated action during preflight

- **WHEN** the person invokes the same maintenance action again while its prerequisite check is pending and later cancels that job
- **THEN** only one check and one job occur, the dialog closes on cancellation without reopening a placeholder, and the Jobs card and filter classify it as cancelled rather than failed

#### Scenario: Owned cleanup is still pending

- **WHEN** Cancel was chosen and owned cleanup has not finished
- **THEN** the button stays labelled Cancel and disabled, the last title and subtitle stay unchanged, and the dialog closes only after the cancelled result arrives

#### Scenario: Cancellation cannot be requested

- **WHEN** the server rejects or cannot receive a Cancel request
- **THEN** the dialog reports the error, remains open and allows another cancellation attempt instead of falsely reporting cancellation
