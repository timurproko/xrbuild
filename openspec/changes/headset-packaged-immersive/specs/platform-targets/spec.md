# Platform targets spec delta

## ADDED Requirements

### Requirement: Headset packages open immersive in Meta's browser

A Headset package SHALL open the app's published page through Meta's Android Browser Helper, with its focus activity, `horizonos.pwa.APP_MODE` set to `immersive` and the VR launcher category on the launcher activity, so Meta's browser shows the page in its immersive WebXR tab. The helper SHALL be downloaded from its pinned release only when no copy is cached, checked against the pinned digest before every build, and never stored in the repository. The package SHALL carry no copy of the app.

#### Scenario: Package of a published app
- **WHEN** the person builds a headset package for a published app
- **THEN** the package declares Meta's helper, the immersive app mode and the VR launcher category, and opens the published address

#### Scenario: Helper differs from its pin
- **WHEN** the cached helper does not match the pinned digest
- **THEN** Build stops before Gradle and says so

#### Scenario: Site does not serve the package association
- **WHEN** the published site's `assetlinks.json` lacks the package and signing certificate
- **THEN** Meta's browser closes the page, so the publisher's association record for that package must exist before the package is installed

#### Scenario: Updating an installed package
- **WHEN** a later version is built with the same package ID and signing key
- **THEN** it installs over the earlier version with a higher version code
