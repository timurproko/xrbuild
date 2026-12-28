# Proposal

## Why

Packaged headset apps were generated with Google's Android Browser Helper, so Meta's browser could open them flat instead of in its immersive WebXR tab. Apps that work in the immersive tab use Meta's helper, an immersive app-mode marker and the VR launcher category.

## What Changes

- Packaged headset apps are built on Meta's Android Browser Helper with its focus activity, mark `horizonos.pwa.APP_MODE` as `immersive` and join the VR launcher category.
- The helper is under the Meta Platform Technologies SDK License. It is never committed: only the acknowledged Setup step downloads the pinned release, and every build checks the pinned digest, including the bytes handed to Gradle. Packaging library Setup resolves the same dependencies so builds stay offline.
- Apps still open their published page; a published app is immersive only while its site serves an `assetlinks.json` for the package and signing certificate.

## Capabilities

### Modified Capabilities

- `platform-targets`: Headset packages launch the published page in Meta's immersive tab.

## Impact

The headset packager plugin, its Setup row and README. Embedded headset packages are out of scope.
