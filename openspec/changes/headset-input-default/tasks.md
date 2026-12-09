## 1. Headset apps resolve Hand to WebXR hands by default

- [x] 1.1 Add `headset: { hands?, controllers? }` to the manifest type and validation, and list it as personal app configuration, with tests.
- [x] 1.2 Add `resolveHeadsetInput` and use it in `effectiveSelection` for `target: "webxr"`, without writing the Hands preset, with tests for a fresh app, a native-provider preset and hands turned off, and a host-target test that is unchanged.

## 2. Headset pages carry the hands and controllers settings to the runtime

- [x] 2.1 Stamp `__APP_XR_INPUTS__` in headset packages and headset-app publications through `handPolicyDocument`, with tests.
- [x] 2.2 Read the stamp with `headsetInputs()` in the runtime and request `hand-tracking` from it in `enterXR`, with fake-session tests for default, hands off and an unstamped host page.

## 3. The headset Build tab offers Hands and Controllers

- [ ] 3.1 Show Hands and Controllers checkboxes in the headset Build tab, both checked when unset, writing `false` only, with a UI test.
- [ ] 3.2 Describe the headset input default in `packages/runtime/README.md` and `embedded/plugins/platform-headset/README.md`.
