## Why

Debug Tests left the person guessing. A timed wait showed a still line such as `Cable: asleep, 20 s`, so nobody could tell how much longer to wait. The run log counted past its total (`Step 12 of 11` in Headset stereo photos, `Step 4 of 3` in WebXR Hands recording, `Step 9 of 7` in Headset VR and MR). The test window carried a Running pill where the Apps list shows a green dot. An All steps run marked every step it finished Done and put its outcome on the last one, so an App launch run whose steps 3 and 4 failed and step 5 passed showed 3 and 4 Done and 5 Failed. A Headset VR and MR run whose answers were all right ended incomplete with one long sentence about a missing comparison. Done was grey in Tests and green in Results, written in two capitalizations, and the badges sat at different places in the two tabs. An opened result had two copy buttons for the same ZIP.

## What Changes

- Every timed wait in every Debug Test counts down each second beside its line, as m:ss, from a deadline the test engine carries, so a reopened window or a slow page shows the true time left. A wait that can end sooner says "at most" and moves on when it ends; at zero the line says what the step does next; a wait with no known limit shows no count. The count keeps its width and is not spoken each second. Tests write their waits with one shared helper.
- The run log's step count never passes its total in any test: the totals are right, and a relaunch that repeats steps raises the total instead.
- The test window shows the Apps list's status dot on its top-right corner instead of the Running pill, green while running and in the warning colour while blocked, with a name of its own. Its large line says Running where it said Test in progress. The dot's rules move from the Apps page stylesheet to the design system.
- Each step's own outcome is saved with the run, for every test, and the step list shows it in the badge Results uses, with one capitalization in both tabs. A finding that belongs to no step, such as missing frame times, leaves the steps that did their part Done and reads as one short reason. A run saved before shows a result only on All steps and on a step run alone.
- The Tests badges keep a row's right space from a shared row token, and the first row's badge stays at the same place when switching between Tests and Results.
- An opened result copies its ZIP only with the result's own copy button, which stays in sight while the result is open; a run without a ZIP keeps a copy button on each file.

## Capabilities

### Modified Capabilities

- `debug-module`: Debug test steps show their own saved result in Results' badge; the test window's running dot and Running line; one copy button for a result's ZIP; Tests badges placed as Results'.
- `pc-checks`: Timed waits count down from the engine's deadline; the step count never passes its total; findings name their step.

## Impact

The pc-checks engine and its checks (a shared wait helper, step totals, findings per step), the control panel's Debug Tests server (wait deadline and per-step outcomes in the run state and the saved report), the Debug Tests page and test window, the design system (status dot, countdown, row tokens) and their unit, server and Chrome tests.
