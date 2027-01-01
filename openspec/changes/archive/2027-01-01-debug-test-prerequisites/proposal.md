## Why

A Debug Test that needed tools installed asked for them inside its running window: the Embedded Headset package test listed Headset setup's rows there, with their licenses and Install buttons, after Play. The person learned what was missing only once the test had started, and a failed install ended up in the window meant for the test. Tools already on the PC could also read as missing: Android platform-tools installed with the Android SDK did not count for Headset setup, while the panel used them to reach the Quest.

## What Changes

- Everything a Debug Test needs installed is listed in the page's Prerequisites, one compact row per item: its state, its license and Install, Update for an older version, or the short reason of a failed install with Retry. An item that needs another first says so. Play stays disabled, with a short reason, until every item is ready. A test that needs nothing on the chosen platform and app shows no Prerequisites block.
- Each test lists only what it needs: the Embedded Headset package test lists Headset setup's rows and the app signing identity; every headset test lists Android platform-tools; Headset VR and MR, Headset stereo photos and WebXR Hands recording on the headset also list XR Build Dev on the Quest. Desktop, Browser and camera tests list none.
- The test window holds only the test: its own steps, questions and progress for the work the app does by itself. It never installs or asks for a license. When an item stops being ready after Play, the run ends with a short reason and the item shows in Prerequisites.
- An installed tool of an older version than the test needs counts as missing, and its row offers Update.
- The Android SDK's own platform-tools count as installed, so a tool already on the PC reads Ready for every test.
- The current substep dot in a test window has a thin ring in its colour, with a small gap, so the current part is easy to see in the headset.
- `docs/pc-checks.md` states the rule for new Debug Tests, and a test fails when any test's window text asks for an install or a license.

## Capabilities

### Modified Capabilities

- `debug-module`: Debug Test installs are Prerequisites before Play; the test window holds only the test; the current substep dot has a ring.
- `pc-checks`: The Embedded Headset package test's Headset setup rows are ready before Play.

## Impact

Control-panel Debug Tests page, server routes for a test's prerequisites and their installs, the pc-checks engine and the headset packager's setup rows, with unit, server and Chrome tests.
