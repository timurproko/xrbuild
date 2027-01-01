## Why

An app that uses Voice Assistant could not listen when it ran on Browser: the panel page that frames an app served by its dev
server gave the frame fullscreen and XR only, so the browser refused the microphone before the person was asked. Desktop
runs already let such an app open the microphone. Separately, the developer view kept saying the commands model was loading
after it had loaded or failed, because it read the status only when something else drew it again.

## What Changes

- A Browser run of an app whose `componentLibraries` declares `bundled:voice-assistant` tells the framing page so, and that
  page lets only the app's own dev origin ask for the microphone. The browser still asks the person. Other apps stay refused.
- The declaration test is shared with Desktop runs, so both read it the same way.
- The developer view draws the commands model's status at each change: loading with its percentage, ready and failed.

## Impact

Affects the panel's Browser run wrapper page and its launch address, and the Voice Assistant developer view and commands
model client. Headset runs and built Browser runs open the app as the page itself and are unchanged.
