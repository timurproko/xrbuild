# Design

## Restart after Update

The rebuild dialog asks for a non-forcing in-place restart once a successful Update reports a restart requirement. The server refuses that restart while an app runs or other panel work is active; the dialog then shows the result with Restart and Close, as before. A failed Update never restarts on its own. While the restart dialog is open, requests the restarting panel refuses or cannot answer are not reported, and the page keeps the plugin list it already loaded.

## Running app in every header

`GET /api/run/state` returns the run state without its log, so every page can poll it cheaply. A shared header control (`app-run-header.js`) shows the running app's status with Stop and Pause on tool pages, Plugins and Settings. Debug's background run is excluded, because Debug stops it whenever the page is left.

## One run control

Start/Stop, Pause and the status form one fixed-width pill (`.xrb-run-control`). The status is as wide as the longest caption and centred, so nothing moves as the state changes. `lifecycleStatusLabel` gives one capitalised word per lifecycle phase, and `runStatusTone` maps it to a colour. The Apps list run dot reads the same tone, so the two always agree. On Hands, tracking detail (Waiting, No hands, Stalled, Dropped) goes to the Display box, not the run control.

## Pause

The panel sends `kSetPause` to the host, which forwards it to the page at once as a retained `kPause` message, so a reconnecting page also starts paused. The runtime's frame gate holds `requestAnimationFrame` callbacks while paused, so the last frame stays on screen. Every new or ended run resets pause. Hands freezes its preview and keeps the last hands drawn while acquisition continues. Debug cards hold their values. The button reacts on click, before the host confirms.

## Shared plugin builds

A native build receipt records a fingerprint of the plugin SDK headers and `deps.lock.json`, with line endings normalised. A receipt from another core checkout is accepted when its fingerprint matches. A receipt without a fingerprint still needs the same core. Hand-mesh plugins build their own program through setup, so they are not judged by a native receipt, and the host does not scan their folders for provider DLLs.

## Synthetic hands

The built-in simulated input gains a still open pose and authored clips (still, wave, pinch, grab, point and tap, count, circle), chosen through an `animation` config. The Hands page offers it as Synthetic hands, with an Animation choice that travels with Start and restarts a running session.

## Skeleton shininess

The hand profile's shininess (0 to 1, default 0.9) sets bone roughness to 1 minus shininess, with joints softer than bones. It also scales a small studio environment map owned by the hand material, so the gloss is visible even in an app scene without its own environment.

## Rebuild Cancel

Each job has an `AbortController`. Only host rebuilds are cancellable: Cancel kills the whole process tree (`taskkill /T /F` on Windows, which reaches MSBuild and its compilers) and the job ends through the failed-build path, reading Rebuild cancelled.

## Out of scope

Several hand-mesh layers in one preset or app, which is a separate change.
