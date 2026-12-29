## MODIFIED Requirements

### Requirement: Headset packages open immersive in Meta's browser

A Headset package SHALL open either the embedded app on localhost or its published page through Meta's Android Browser Helper, with its focus activity, `horizonos.pwa.APP_MODE` set to `immersive` and the VR launcher category. The helper SHALL be acknowledged in Setup, digest-checked before every build and never stored in the repository. Both modes SHALL retain the source archive; only Embedded SHALL carry an executable copy of the app.

#### Scenario: Package of a published app
- **WHEN** the person builds a headset package with Embedded off for a published app
- **THEN** the package declares Meta's helper, the immersive app mode and the VR launcher category, and opens the published address. Build downloads nothing: it reuses the verified helper from Setup's cache and runs Gradle offline from the Packaging library's read-only dependency cache

#### Scenario: Setup before first use
- **WHEN** the person installs Meta's helper in Setup
- **THEN** Setup requires acknowledging its license first and records the verified copy, and the Packaging library step stays unavailable until then

#### Scenario: Helper not installed
- **WHEN** Setup has not recorded Meta's helper or the recorded copy fails its digest, including on a hand-made toolchain
- **THEN** Setup shows the helper step as not ready, and Build refuses before removing any earlier package, using only a cache-only digest check

#### Scenario: An older managed offline cache
- **WHEN** Setup checks a managed Packaging library cache that was not warmed for the pinned helper
- **THEN** it marks the library row not ready, offers its existing license-gated Install action once the prerequisites and helper are verified, and marks the row ready after a successful refresh. Status checks download nothing and do not require a custom toolchain or an already-current cache to refresh

#### Scenario: Repair a corrupt managed helper
- **WHEN** the person acknowledges the helper license and runs its Setup step with a corrupt regular file at the managed path
- **THEN** Setup replaces that copy only after verifying the downloaded bytes against the pin. A failed verification or cancellation before replacement preserves the existing copy

#### Scenario: A linked helper path
- **WHEN** the helper file or an ancestor is a link, or the helper file has multiple hard links
- **THEN** the installer refuses without deleting the link or changing its target

#### Scenario: Helper differs from its pin
- **WHEN** the cached helper does not match the pinned digest
- **THEN** Build stops before Gradle and says so

#### Scenario: Site does not serve the package association
- **WHEN** the published site's `assetlinks.json` lacks the package and signing certificate
- **THEN** Meta's browser closes the page, so the publisher's association record for that package must exist before the package is installed

#### Scenario: Updating an installed package
- **WHEN** a later version is built with the same package ID and signing key
- **THEN** it installs over the earlier version with a higher version code
