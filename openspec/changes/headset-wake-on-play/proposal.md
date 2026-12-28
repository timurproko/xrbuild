## Why

Pressing Play on a sleeping Quest did not open the app: Meta's browser was observed to crash right after it was launched and the PC received no page request. The earlier plan said not to wake the headset by force; this change replaces that with waking it.

## What changes

- Play reads the headset's power over adb, read-only, before it opens the app. An awake or unreadable headset starts as before with no added wait.
- A sleeping or standby headset is sent Meta's simulated put-on, polled about once a second until awake, and the app opens once. Stop while waiting opens nothing.
- The proximity sensor is handed back when the app's page has loaded, at Stop, after a failed start, and at the next headset connect or panel start when an earlier run could not hand it back.
- A remembered Wi-Fi headset that does not answer yet stays selectable and is waited for.
- PC check 13 (`wake`) lets the headset sleep, presses Play over the cable and Wi-Fi and reports what the log shows.

## Impact

`packages/control-panel` (headset adb, startup, panel), `tools/pc-checks`, `docs/pc-checks.md`, `docs/development.md` and the headset plugin README.
