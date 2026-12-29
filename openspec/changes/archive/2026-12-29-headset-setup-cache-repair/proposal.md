## Why

After the immersive launcher upgrade, a Setup-managed offline cache can still show the Packaging library as Ready even though it predates the helper. Setup also refuses to repair a regular helper file that fails its pin. Both cases currently require manual file or configuration changes.

## What Changes

- Offer the existing Packaging library install in Headset Setup when its managed offline cache predates the pinned helper. Keep the existing prerequisite and license checks; opening Setup does not install anything.
- Let the license-gated helper step replace a corrupt managed regular file only after verifying the replacement. Refuse linked paths and preserve their targets.
- Keep Build offline and its helper refusal in place; point people to Setup instead of manual removal. Leave the immersive launcher, XR Build Dev, custom toolchains, and signing behavior unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: Headset Setup detects stale managed caches and repairs corrupt managed helper files without touching links.

## Impact

The bundled Headset packager supplies different states to the existing checklist. It reuses the Packaging library install and its offline Gradle warm-up. No new dependency, bundled binary, service, API, or layout is needed.
