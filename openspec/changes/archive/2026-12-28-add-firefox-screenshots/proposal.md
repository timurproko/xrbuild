# Proposal

## Why

Screenshots could capture a Browser preview only in Chrome and Edge, through their debugging pipe. A Firefox preview had no capture path at all. Two defects surfaced while checking it: the run bar camera vanished once an app started, and a Firefox preview counted as stopped right after Start while its window stayed open out of Stop's reach.

## What Changes

- Capture a Firefox preview through WebDriver BiDi. Firefox starts with a remote debugging port on 127.0.0.1, and the panel opens and holds its one session until the preview ends.
- When a Firefox preview cannot be captured, the camera's message says why and asks to stop and start the preview again.
- Start Firefox previews with `--wait-for-browser`, so the panel keeps the browser process it started and Stop closes the window.
- Give every run control its own camera button, so the camera stays in the Apps run bar while an app runs.

## Capabilities

### Modified Capabilities

- `control-panel`: Browser screenshots cover Firefox previews, and the run bar camera stays in place while an app runs.

## Impact

- Panel: new `firefox-bidi.ts`; `preview-browser.ts` registers each preview's capture; `host-runner.ts` asks for it; the `screenshots` UI feature mounts one camera per run control.
- Firefox previews show Firefox's remote control styling in the address bar (a striped bar and a robot icon) and use its remote agent's recommended settings, which also skip the first-run terms dialog. Fullscreen previews show no address bar.
- While the panel holds a Firefox preview's session, no other program can drive that preview remotely.
