# Proposal

## Why

Screenshots must capture a Browser preview in whichever browser the panel is open in, not in a named few. The first version told a Firefox preview by its program name, `firefox.exe`, so LibreWolf, Waterfox and other Firefox-based browsers were started with Chromium's flags and could neither run the preview properly nor be captured. Its wording also spoke of Firefox alone, as if other browsers were left out.

On the default branch, the run bar camera also kept disappearing while a Headset app launched and ran, and its icon looked too big beside Stop and Pause.

## What Changes

- The panel tells a browser's engine from its program files: a browser with the Gecko library `xul.dll` beside its program is Firefox-based, and every other browser is Chromium-based. The program's name no longer matters.
- One table holds, for each engine, how the preview browser starts and how Screenshots reads its page: Chromium's debugging pipe, or a WebDriver BiDi session for a Firefox-based browser.
- Capture messages name the browser, not Firefox.
- The run bar camera stays on every frame while an app launches and runs, and its icon is drawn at 90% of the run bar icon size.

## Capabilities

### Modified Capabilities

- `control-panel`: Browser preview screenshots work in any Chromium-based or Firefox-based browser, whatever its name; the run bar camera stays steady and draws 10% smaller.

## Impact

- Panel: `firefox-bidi.ts` becomes `webdriver-bidi.ts`; `preview-browser.ts` gains `browserEngine` and its engine table; `host-runner.ts` words its missing-connection message for any browser; the `screenshots` feature sizes its camera icon.
- A browser on neither engine is started as a Chromium browser, as before. If it ignores Chromium's debugging pipe, its capture ends with a message after the pipe's 10-second wait.
