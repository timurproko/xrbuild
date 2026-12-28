# Proposal

## Why

Screenshots must capture a Browser preview in whichever browser the panel is open in. They captured one only in Chromium-based browsers, through the DevTools debugging pipe, so a preview in Firefox or another Firefox-based browser had no capture path at all. Two defects showed up alongside it: a Firefox preview counted as stopped right after Start while its window stayed open out of Stop's reach, and the run bar camera kept disappearing while an app launched and ran, with an icon that looked too big beside Stop and Pause.

## What Changes

- The panel tells a browser's engine from its program files: a browser with the Gecko library `xul.dll` beside its program is Firefox-based, and every other browser is Chromium-based. The program's name does not matter.
- One engine table holds, for each engine, how the preview browser starts and how Screenshots reads its page: Chromium's debugging pipe, or, for a Firefox-based browser, a WebDriver BiDi session on a 127.0.0.1 port that the panel opens and holds until the preview ends.
- Firefox-based previews start with `--wait-for-browser`, so the panel keeps the browser process it started and Stop closes the window.
- A capture that fails says why and asks to stop and start the preview again.
- Every run control gets its own camera button, so the camera stays in the Apps run bar on every frame while an app launches and runs. Its icon draws at 90% of the run bar icon size.

## Capabilities

### Modified Capabilities

- `control-panel`: Browser preview screenshots work in any Chromium-based or Firefox-based browser, whatever its name; the run bar camera stays steady and draws 10% smaller.

## Impact

- Panel: new `webdriver-bidi.ts`; `preview-browser.ts` gains `browserEngine` and its engine table and registers each preview's capture; `host-runner.ts` asks for it; the `screenshots` feature mounts one camera per run control and sizes its icon.
- Firefox-based previews show the remote control styling in the address bar (a striped bar and a robot icon) and use the remote agent's recommended settings, which also skip the first-run terms dialog. Fullscreen previews show no address bar.
- While the panel holds a Firefox-based preview's session, no other program can drive that preview remotely.
- A browser on neither engine is started as a Chromium browser, as before. If it ignores Chromium's debugging pipe, its capture ends with a message after the pipe's 10-second wait.
