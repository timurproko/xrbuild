## RENAMED Requirements

- FROM: `### Requirement: Headset has one published immersive launch policy`
- TO: `### Requirement: Headset supports embedded and published immersive launch`
- FROM: `### Requirement: Headset Build requires a live publication`
- TO: `### Requirement: Published package builds require a live publication`
- FROM: `### Requirement: Headset Build explains publication-owned input settings`
- TO: `### Requirement: Headset Build preserves settings delivery`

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

### Requirement: Embed option per platform

Every selectable package platform SHALL offer an Embedded setting, checked by default. When checked, the package SHALL contain the built app and run it locally. When unchecked, the package SHALL open the app's published address and Build SHALL be refused before a job starts while the app has no published address.

#### Scenario: Default package
- **WHEN** an app is packaged without changing Embedded
- **THEN** the package contains the built app and runs without network access

#### Scenario: Unembedded package of an unpublished app
- **WHEN** Embedded is unchecked and the app has no published address
- **THEN** Build shows a publication notice with a Publish button and does not start a package job

### Requirement: Headset supports embedded and published immersive launch

Headset SHALL offer embedded and published immersive launch modes through Meta's browser, without using a local Android WebView. Both modes SHALL preserve the source archive, signing identity and final-artifact integrity checks.

#### Scenario: Ordinary Headset package
- **WHEN** the person builds a current published app for Headset with Embedded off
- **THEN** the APK points its launcher at that HTTPS app with the existing XR-entry request, independently of local Headset Run
- **AND** the verified source inventory remains included without executable built-app assets or a local-content server

#### Scenario: Legacy Embedded setting
- **WHEN** a Headset project contains an Embedded choice
- **THEN** reading and saving preserves that choice without dropping other settings
- **AND** an absent choice selects Embedded by default

#### Scenario: Embedded Headset package
- **WHEN** the person builds a Headset package with Embedded on
- **THEN** the APK includes the verified built app and opens it in Meta's immersive browser through its own localhost server with the XR-entry request
- **AND** it serves an association naming its package and signing certificate

#### Scenario: Local server isolation
- **WHEN** another host, a traversal path or a method other than GET or HEAD is requested
- **THEN** the server refuses the request and serves no outside file
- **AND** valid localhost requests support byte ranges and appropriate media types

#### Scenario: Stable origin and lifecycle
- **WHEN** the same package ID is built at another version
- **THEN** its localhost port stays unchanged and its service lasts for the browser task
- **AND** a conflicting port stops launch rather than opening another server

### Requirement: Published package builds require a live publication

A package that opens a published page SHALL require a live canonical HTTPS publication of the app. Without one, Build SHALL show the platform-specific Publish notice and the server SHALL refuse a direct Build request before any job starts. Embedded packages SHALL NOT require publication or show that notice.

#### Scenario: Not published
- **WHEN** the app has no live publication and Embedded is off
- **THEN** Build shows "Publish this app before building for Headset." on Headset, with a Publish button, and no package job starts

#### Scenario: Published
- **WHEN** the app's selected HTTPS route is live
- **THEN** no publication warning is shown and Build is available subject to existing toolchain, signing and job checks
- **AND** an online package opens whatever is live at that URL, with no check that it matches the local source

#### Scenario: Request bypasses the page
- **WHEN** an online Build request for an unpublished app reaches the server directly
- **THEN** it is refused with 409 before any job starts and the project is not rewritten

#### Scenario: Other platforms
- **WHEN** an app is built for Desktop, Browser or Station
- **THEN** the Publish notice appears only when Embedded is off and the app is unpublished

#### Scenario: Embedded without publication
- **WHEN** Embedded is on and the app has no publication
- **THEN** Build does not require a published destination and no publication notice is shown

### Requirement: Headset Build preserves settings delivery

Headset package settings SHALL retain their publication and Embedded behavior without displaying settings-update guidance in Build. Build SHALL retain the existing unpublished notice when the package opens a published page and the app is unpublished.

#### Scenario: Changed settings on an already published app
- **WHEN** the person changes a Headset input option, Run preset or controller binding after publishing and selects published mode
- **THEN** Build does not display a re-publishing hint and remains available under the existing live-publication guard
- **AND** building alone leaves the live page unchanged

#### Scenario: Publication updates an existing launcher
- **WHEN** the person re-publishes changed input settings or mappings at the same canonical route
- **THEN** the already installed launcher uses those published settings on its next page load without an APK rebuild solely for those settings

#### Scenario: Unrelated platforms
- **WHEN** the selected Build slot is not Headset
- **THEN** its publication and input behavior is unchanged and no settings re-publishing hint is shown

#### Scenario: Embedded settings change
- **WHEN** the person changes applicable settings and selects Embedded on Headset
- **THEN** Build does not display a settings-update hint and a rebuilt package is needed to apply them
