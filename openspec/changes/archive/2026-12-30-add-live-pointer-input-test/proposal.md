## Why

The controller model, round on-top dot and live Pointer and Input checks have no Debug Tests entry. The Headset Hands and Controllers test relaunches the app for each style and asks only where the dot is and whether it is sharp, so the wearer cannot run the live checks from Debug.

## What Changes

Debug Tests gains one Headset test, Live Pointer and Input, with three steps on a disposable Dev server copy over the cable: Realistic models, Live Pointer and Live Input. The panel changes each Pointer and Input setting itself while the app runs, asks the wearer after each change, reads back the saved values after Stop and keeps every answer and reading in one shareable report.

## Capabilities

### Modified Capabilities
- `pc-checks`: A headset test that changes Pointer and Input while the app runs.

## Impact

PC check engine, observations and a new live test module, the Debug Tests catalog and Prerequisites, the shareable report's reading vocabulary and the PC checks guide. No new route, service or console script.
