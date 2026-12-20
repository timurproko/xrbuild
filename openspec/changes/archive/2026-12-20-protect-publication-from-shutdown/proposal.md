# Proposal

## Why

A publication can change a live site and cannot be cancelled after it starts. Restart or Quit can still end the panel process that owns it, even while the job is working.

## What Changes

- Refuse Restart and Quit while a publication is queued or running, even if the request confirms stopping other work.
- Refuse new publications once Restart or Quit is accepted. Explain the active publication on the status-bar Restart control and let people try again when it ends.

## Capabilities

### Modified Capabilities

- `control-panel`: protect publication jobs from the panel's Restart and Quit paths.

## Impact

Panel shutdown and job admission, status-bar feedback, and focused HTTP and browser coverage. No publisher, restart mechanism, dependency or data format changes.
