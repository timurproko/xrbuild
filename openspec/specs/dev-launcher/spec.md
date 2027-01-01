# dev-launcher Specification

## Purpose

Runs a Dev command inside its own Windows Job Object so that Stop ends every descendant and reports whether the job is empty.

## Requirements

### Requirement: A Dev command runs inside its own Job Object from its first instruction

The Dev launcher SHALL create a kill-on-close Job Object without breakaway, create the command suspended already inside it, verify the membership and only then resume it, including when the launcher itself runs in a job. If the job cannot be set up it SHALL start nothing and exit with a reserved code. It SHALL need no administrator rights and have no uncontained start.

#### Scenario: A child forks at once
- **WHEN** the command forks many children immediately and then exits
- **THEN** the launcher ends every descendant, waits for the job to be empty and reports it

#### Scenario: A parent exits before its grandchild
- **WHEN** a middle process exits while its child still runs
- **THEN** the grandchild is ended with the job before the launcher exits

#### Scenario: The launcher is nested
- **WHEN** the launcher runs inside another job, including another launcher's
- **THEN** it starts and ends its command, and stopping the outer job ends the inner tree

### Requirement: The launcher is transparent to the command

The launcher SHALL pass the text after `--` as the child's command line unchanged, let the child inherit its environment and folder, give it NUL as stdin, pass stdout and stderr through as its own handles, and carry a Node IPC channel described in the startup information to the child.

#### Scenario: A cmd wrapper
- **WHEN** the command is `cmd.exe /d /s /c "..."` with quotes and `%VAR%`
- **THEN** cmd receives the same text and expands the variable from the inherited environment

#### Scenario: A prepared worker
- **WHEN** the owner spawns the launcher with an IPC channel and the worker sends `ready` and answers `activate`
- **THEN** both messages arrive

### Requirement: Stop ends the whole tree

On a request through its control pipe, or when the pipe's owner closes it, the launcher SHALL terminate the job and wait until it has no active process. The pipe SHALL be limited to the launcher's logon session. A pipe that cannot be served SHALL be reported as such, never as a Stop.

#### Scenario: Stop
- **WHEN** the owner writes to the control pipe while the tree runs
- **THEN** the tree is gone, the launcher exits with the last line `job empty, root exit 1, stopped`

### Requirement: Exit reports the job truthfully

After any end of the root the launcher SHALL end leftover members and exit with the root's code only once the job is empty; if the job still has active processes after ten seconds it SHALL exit 122. Its last stderr line SHALL say `job empty, root exit <code>` (with `stopped` after a Stop), `job not empty: <n> processes`, or what could not be confirmed. Exit codes 120 to 124 are the launcher's own; a root code in 120 to 125 is returned as 125.

#### Scenario: The launcher is killed
- **WHEN** the launcher process is terminated
- **THEN** closing its job ends every process of the tree, though no report can follow

#### Scenario: The root fails
- **WHEN** the root exits with a code in the launcher's reserved range
- **THEN** the launcher exits with 125 and the last line carries the exact code
