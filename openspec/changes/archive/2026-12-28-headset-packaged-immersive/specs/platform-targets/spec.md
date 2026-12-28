# Platform targets spec delta

## ADDED Requirements

### Requirement: Headset packages open immersive in Meta's browser

A Headset package SHALL open the app's published page through Meta's Android Browser Helper, with its focus activity, `horizonos.pwa.APP_MODE` set to `immersive` and the VR launcher category, so Meta's browser shows the page in its immersive WebXR tab. The helper SHALL be acknowledged in Setup, digest-checked before every build and never stored in the repository. The package SHALL carry no executable copy of the app, only the retained source archive.

#### Scenario: Package of a published app
- **WHEN** the person builds a headset package for a published app
- **THEN** the package declares Meta's helper, the immersive app mode and the VR launcher category, and opens the published address. Build downloads nothing: it reuses the verified helper from Setup's cache and runs Gradle offline from the Packaging library's read-only dependency cache

#### Scenario: Setup before first use
- **WHEN** the person installs Meta's helper in Setup
- **THEN** Setup requires acknowledging its license first and records the verified copy, and the Packaging library step stays unavailable until then

#### Scenario: Helper not installed
- **WHEN** Setup has not recorded Meta's helper or the recorded copy fails its digest, including on a hand-made toolchain
- **THEN** Setup shows the helper step as not ready, Setup's installer refuses a present copy that fails the pin and leaves it for the person to remove, and Build refuses before removing any earlier package, using only a cache-only digest check

#### Scenario: Helper differs from its pin
- **WHEN** the cached helper does not match the pinned digest
- **THEN** Build stops before Gradle and says so

#### Scenario: Site does not serve the package association
- **WHEN** the published site's `assetlinks.json` lacks the package and signing certificate
- **THEN** Meta's browser closes the page, so the publisher's association record for that package must exist before the package is installed

#### Scenario: Updating an installed package
- **WHEN** a later version is built with the same package ID and signing key
- **THEN** it installs over the earlier version with a higher version code
