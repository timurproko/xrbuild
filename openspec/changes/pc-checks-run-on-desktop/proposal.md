## Why

A PC check stopped at once on an app whose Run platform was Headset, saying to set Desktop in the panel, and then opened Explorer in front of its own window. The window waiting behind Explorer looked as if it had closed, so the person saw neither the reason nor a way on. PC checks are meant to run every setting they need by themselves and never ask the person to switch one by hand.

## What Changes

- A check that runs an app whose Run platform is Headset or Browser switches it to Desktop through the panel, as choosing Desktop under Run > Platform does, runs the app, and puts the platform back when the check ends, whether it finished or stopped.
- A platform chosen in the panel during the check stays as chosen; the log says so.
- Ctrl+C or closing the window puts a switched platform back before the script ends.
- A panel that refuses the switch stops the check with its answer before anything runs.
- A stopped check ends its window with the reason and the log's path, and opens Explorer only after the person presses Enter. A finished check opens Explorer at once, as before.
- `docs/pc-checks.md` describes both.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pc-checks`: a check runs a Headset or Browser app on Desktop and puts the platform back; a stopped check keeps its reason in front until Enter.

## Impact

`tools/pc-checks/pc-checks.mjs`, its tests and `docs/pc-checks.md`. No panel change: the check uses the panel's existing Run platform route. While a check runs, the panel shows Desktop as the app's Run platform.
