## Why

The Tracker tuning sweeps are the last entries on the Debug Tests over-limit list, and neither needs anyone at the cameras after the recording is saved. The two Turn wait tests are estimated at five minutes each and leave no margin for slower startup or cooling.

## What Changes

- Start each Tracker tuning sweep once in Debug Tests. Run individually bounded cases unattended, with one saved result per engine and the same recording across variants and rates.
- Remove those two playable sweep cases and their time-limit exceptions once the unattended replacement is available. Keep Camera recording and both fresh-frames tests in Debug Tests.
- Keep the 60-second Turn wait verdict but give the off and on replays separate deadlines. Add a one-Play comparison of the 40- and 60-second windows on both engines. Shorten Turn wait only in a follow-up after the saved comparison passes.

## Capabilities

### Modified Capabilities

- `pc-checks`: the unattended Tracker tuning batches and the Turn wait case deadlines and validation.

## Impact

Debug Tests catalog, replay runner, timing regression tests and PC checks documentation. The workspace benchmark owns variant selection and bounded replays and is delivered separately before the panel replaces the long cases.
