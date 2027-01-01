## Why

Every Browser launch of the App launch Debug test ended at once with exit code 9 and no window, on every PC. The panel starts a Browser launch in the program that asked for it, read from the asking connection. A Debug test's launches are asked for by the test itself, inside XR Build's own process, so the panel started XR Build's own runtime with browser arguments, and that runtime refused them.

## What Changes

- A Debug test's Browser launches open in the browser that pressed Start, read while that Start request is still open.
- The panel starts a Browser launch only in a program it recognizes as a browser from its engine files, and otherwise refuses with the program's name and starts nothing.

## Capabilities

### Modified Capabilities

- `pc-checks`: Debug tests open Browser launches in the browser that pressed Start.
- `control-panel`: A Browser launch starts only a browser.

## Impact

Browser launches of the App launch test and of the WebXR Hands test's Browser step. Play from the panel page is unchanged.
