## Why

The Debug FPS card draws the host's page rate limit, and the host no longer declares it as a Session card field. The
Debug guide's card table and the debug-module spec still place Page rate limit on the Session card, so they describe a
row that card does not have.

## What Changes

- The debug-module governor change scenario says the Session card shows the governor's line with the change and its
  cause, without a page rate limit row, and a new scenario says the FPS card shows the new page rate limit.
- The Debug guide's card table lists the page rate limit in the FPS row and drops it from the Session row, and its
  governor section points to the Session card for the Frame governor line.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: the page rate limit shows on the FPS card, and the Session card keeps the governor's line.

## Impact

Documentation and spec only. The overlay, the Debug page, the host's session topic and its declaration do not change:
the session topic still carries the page rate limit value, which the FPS card reads.
