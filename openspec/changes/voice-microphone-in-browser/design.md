## Context

A Browser run with a dev server opens `pages/fullscreen-preview.html` on the panel origin, which frames the app at its dev
origin. A cross-origin frame gets a permission only when its `allow` attribute delegates it. Desktop runs decide microphone
access from the app's `componentLibraries` (`bundled:voice-assistant`) and the host grants it only to the launch origin.
Built Browser runs and headset runs load the app as the top-level page, where the browser asks as for any page. The icon
studio frames an app to take a picture of it and does not need the microphone.

The developer view took a function that returned the current status and called it while drawing; nothing drew it again
when the status changed.

## Decisions

- One function, `declaresMicrophone(manifest)`, answers for both Desktop and Browser.
- The launch adds `microphone=1` to the wrapper's address for a declaring app. The wrapper then sets the frame's `allow` to
  `fullscreen; xr-spatial-tracking; microphone <app origin>` before it gives the frame its address, because the policy is
  read when the frame navigates. The origin is the dev origin the wrapper already checks to be loopback.
- The browser keeps its own question; nothing grants the permission for the person.
- The commands model client gains `subscribe`, and the developer view takes the model (`model` prop, typed
  `ModelStatusSource`) and reads its status with `useSyncExternalStore`.

## Risks

- Chrome keys a delegated permission to the page the person sees, the panel origin. Once a person allows it for a voice
  app, another voice app framed on the same panel is allowed too; an app without the declaration still gets no delegation
  and stays refused.
- The developer view's `status` prop is replaced by `model`; the test app is its only user.
