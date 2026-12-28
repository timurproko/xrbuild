# Platform targets spec delta

## ADDED Requirements

### Requirement: Headset packages open immersive in Meta's browser

A Headset package SHALL open the app's published page through Meta's Android Browser Helper, with its focus activity, `horizonos.pwa.APP_MODE` set to `immersive` and the VR launcher category on the launcher activity, so Meta's browser shows the page in its immersive WebXR tab. The helper SHALL be downloaded from its pinned release only after the person acknowledges its license, checked against the pinned digest before every build, and never stored in the repository. The package SHALL carry no executable copy of the app, only the verified source archive that Headset packages already retain.

#### Scenario: Package of a published app
- **WHEN** the person builds a headset package for a published app
- **THEN** the package declares Meta's helper, the immersive app mode and the VR launcher category, and opens the published address

#### Scenario: Setup before first use
- **WHEN** the person installs Meta's helper in Setup
- **THEN** Setup requires acknowledging its license first and records the verified copy, and the Packaging library step stays unavailable until then

#### Scenario: Workspace set up before the helper
- **WHEN** the recorded offline Gradle cache predates the helper's dependencies
- **THEN** Setup offers the Packaging library step again to refresh it, and Build stays offline

#### Scenario: Helper not installed
- **WHEN** Setup has not recorded Meta's helper or the recorded copy fails its digest, including on a hand-made toolchain
- **THEN** Setup shows the helper step as not ready and Build refuses before removing any earlier package

#### Scenario: Helper differs from its pin
- **WHEN** the cached helper does not match the pinned digest
- **THEN** Build stops before Gradle and says so

#### Scenario: Site does not serve the package association
- **WHEN** the published site's `assetlinks.json` lacks the package and signing certificate
- **THEN** Meta's browser closes the page, so the publisher's association record for that package must exist before the package is installed

#### Scenario: Updating an installed package
- **WHEN** a later version is built with the same package ID and signing key
- **THEN** it installs over the earlier version with a higher version code
