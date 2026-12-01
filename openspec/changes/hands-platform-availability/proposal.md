# Proposal

## Why

Hands has one provider choice for every platform. When that provider only runs on Desktop (native hand-tracking plugins), the panel still offers Hand input for an app set to Browser, and changing the platform or input fails with "<provider> is incompatible with browser preview/publication". Each provider already declares the platform it runs on (`transport`), but nothing shares that answer, so every surface decides for itself.

## What Changes

- Add one shared platform-availability helper: from the Hands state and the provider registry it answers whether Hand input is available on Desktop and on Browser, and why not.
- The panel's plugin inventory exposes that answer per platform; the Input choice offers Hands only where it is available, and the Settings Hands section follows it.
- Browser previews and Browser publications with a saved Hand input whose selected provider does not run on Browser run without Hand input and say so once in the log, instead of failing. Desktop behaviour is unchanged.
- A provider that does run on Browser (WebXR hands) keeps working exactly as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: Hand input availability is decided per platform from the selected provider's declared platform, shared by the panel and the run and package paths; an unavailable Hand input on Browser is skipped with a logged notice rather than failing.

## Impact

Control panel server (`hands-state.ts` resolution, plugin inventory response) and UI (Input field, Settings Hands section), plus focused tests. No provider ABI, plugin manifest field, native host or runtime change: the existing `transport` declaration is the platform contract. Desktop runs and packages, and WebXR-hands Browser runs, behave as today.
