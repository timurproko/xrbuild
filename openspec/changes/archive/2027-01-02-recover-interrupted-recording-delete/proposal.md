## Why

A process that ends during Delete can leave one take unlistable and hide the rest of the library. Legacy journal claims can likewise outlive their holders, and a non-UUID folder can interrupt startup journal cleanup. The recorded repair task approves this scope.

## What Changes

- Keep listing other takes when a file disappears and reconcile interrupted Deletes during explicit recovery of their owning take.
- Give legacy recovery and journal cleanup the same ended-local-holder rule as the library lock.
- Ignore non-UUID journal directories at startup without ending the scan.

## Capabilities

### Modified Capabilities

- `input-recording-storage`: Defines Delete repair, legacy journal claims and the startup cleanup exception.

## Impact

Recorder storage, its explicit recovery command, startup cleanup and disposable-library tests.
