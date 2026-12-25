## Context

A Headset app is a WebXR page. The panel already serves a built page from its preview route and runs the app's dev script for Desktop's Dev server.

## Decision

A headset run reuses the browser preview pipeline. Its long-lived process is `adb logcat` for the Quest, so the runner's Stop and exit paths apply unchanged; when it ends, the panel closes Quest Browser and removes the `adb reverse` ports. Quest Browser opens `http://127.0.0.1:<port>/` through the shell's launch broadcast, with a VIEW intent as fallback. The Headset Run values and controller bindings are stamped into the served page (built) or injected into the dev page head (Dev server). A full dev reload opens the page in XR again. The Wi-Fi address is saved on this PC; the Connection choice is a browser preference like Dev server.

## Risks

- The launch link is verified on a real Quest only by the `headset` PC check.
- The panel shares adb's default server with other tools; a different adb version on the PC can restart it.
- Quest Browser has no per-tab close over adb, so Stop force-stops the browser.
