## Why

The control-panel spec contradicts itself. Update does not overlap a run or a rebuild says an Update pressed while an app
runs opens no dialog, and A Debug test holds maintenance as a running app does says the same during a test, while the
newer Review what Update brings says choosing Update opens its review dialog first. The panel follows the review: the
review opens, and only the press of its Update is queued, closing the review with no progress dialog or notice.

## What Changes

- Update does not overlap a run or a rebuild says the review opens first while an app runs or starts, and that pressing
  its Update queues the update, closes the review and opens no progress dialog or Update could not start notice.
- A Debug test holds maintenance as a running app does says the same for a Debug test.
- No behavior changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the queued Update while an app runs or a Debug test holds the host opens its review first.

## Impact

Spec wording only. No code, controls, words or routes change.
