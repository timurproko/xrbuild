## Why

On a Meta Quest both hand tracking and controllers are the default input at OS level, but a headset build of a
default app has no hands: the WebXR session asks for `hand-tracking` only when the app's Hand input resolves to the
WebXR provider, and the app template declares only `["mouse"]`, which resolves to `off`. A Hands preset that names a
desktop tracker gives the same result. The author has to know to pick WebXR hands before a headset app works.

## What Changes

- An app built for the headset (`target: "webxr"`) gets WebXR hands by default, whatever its Input list and Hands
  preset say. The panel no longer needs a WebXR provider choice for a headset build.
- A new app setting, `headset: { hands, controllers }`, both on when unset, lets the author turn hands or controllers
  off for a headset build. Controllers are declared here only; reading controller input in the runtime is separate
  work (`controller-input`).
- Headset packages and publications stamp both settings into the page. The runtime requests the optional
  `hand-tracking` session feature from that stamp and exposes the controllers setting for the controller-input work.
- The headset Build tab shows Hands and Controllers checkboxes, both checked by default.
- Host (non-headset) targets, browser previews of host apps and native runs keep their current behaviour.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: headset builds enable WebXR hands by default instead of requiring an explicit WebXR choice.
- `platform-targets`: headset builds declare hands and controllers as inputs, both on by default.

## Impact

- `packages/control-panel/src/projects.ts` (manifest field and validation), `hands-state.ts` (headset resolution),
  `panel.ts` (`effectiveSelection`, packaging and publication stamping), `hand-policy-document.ts`,
  `embedded-source-refresh.ts` (personal field list).
- `packages/control-panel/ui/` headset Build tab.
- `packages/runtime/src/hand-source.ts` (stamped headset input policy) and `index.ts` (`enterXR` feature request).
  No change to `webxr.ts` or the `Interactor`.
- Tests in `packages/control-panel/test/` and `packages/runtime/test/runtime-webxr.test.ts`.
