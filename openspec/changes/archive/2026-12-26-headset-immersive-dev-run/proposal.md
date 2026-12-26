## Why

Headset Run currently treats a browser process as proof of immersive startup. The local app can open in a flat window and still show no app in XR after permission is allowed. Run should open the app itself in XR and report a failure if it cannot.

## What Changes

- Use an installed immersive development runtime for local Headset Run, with explicit one-time setup and no browser interaction on later Runs.
- Keep the existing cable and Wi-Fi routes, app settings, built previews, and live source workflow. Re-enter XR after a full development reload.
- Report readiness only when the current app has drawn an immersive frame; close the owned launch on Stop or failed startup.
- Update the existing headset capture to check the source workflow rather than the last build.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: Headset Run admits and verifies an immersive local launch and explains one-time runtime setup.
- `pc-checks`: The existing headset capture exercises immersive Dev server runs and reloads over cable and Wi-Fi.

## Impact

Headset Run and its setup, the neutral app runtime's managed-preview entry, and the headset PC check. Browser Run, Desktop Run, published pages, installed production launchers, and signing are unchanged.
