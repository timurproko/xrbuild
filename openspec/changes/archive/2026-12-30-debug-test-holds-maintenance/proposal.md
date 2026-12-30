## Why

While a Debug test prepares, before its app launches, the status bar's Restart, Rebuild and Update can be pressed. Restart
offers to stop panel work and cuts the test, and Rebuild and Update end in an error because the test owns capture. A
running app already blocks Restart and Rebuild and queues Update; a Debug test should hold the panel the same way.

## What Changes

- From its preparation to its end, failure or stop, a Debug test makes every page's status bar disable Restart and
  Rebuild with the running app's reason, Stop the running app first.
- Update pressed during a Debug test is queued as it is for a running app, opens no dialog and runs by itself once the
  test ends.
- The panel announces the test's hold on each change and to every page that connects.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: A Debug test holds Restart, Rebuild and Update as a running app does.

## Impact

The panel's Debug test hold, its Update queue and event stream, and the shared console and status bar. No new controls,
words or routes.
