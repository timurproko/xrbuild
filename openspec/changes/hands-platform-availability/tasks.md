# Tasks

## 1. One shared helper decides Hand availability per platform from the selected provider's declared platform

- [ ] 1.1 Add `handAvailability(state, registry)` in `hands-state.ts` returning per-platform availability, provider and reason; unit tests cover native plugin, WebXR hands, no provider and unavailable provider.
- [ ] 1.2 Return `handAvailability` in the plugin inventory response; inventory test asserts both platforms.

## 2. Browser runs and publications skip an unavailable Hand input with one log notice instead of failing

- [ ] 2.1 Make `resolveHandInput` return the off policy with a skipped reason for a browser context whose selected provider is not a browser provider; keep the native-context error; unit tests cover both.
- [ ] 2.2 Log the skipped reason once for browser preview and publication; focused tests assert the run starts and the notice appears.

## 3. The panel offers Hands only on platforms where it is available

- [ ] 3.1 Drive the Input field and the Settings Hands section from `handAvailability` for the app's platform, keeping the saved `hand` input; browser test switches Desktop to Browser and back with a native-only provider selected without an error.
