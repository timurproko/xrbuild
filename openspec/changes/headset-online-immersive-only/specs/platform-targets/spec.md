# Platform targets delta

## MODIFIED Requirements

### Requirement: Embed option per platform

Every package platform except Headset SHALL offer an Embed setting, checked by default. When checked, the package SHALL contain the built app and run it locally. When unchecked, the package SHALL open the app's published address, and Build SHALL be refused before a job starts while the app has no published address. Headset SHALL instead use its fixed published immersive launch policy.

#### Scenario: Default package
- **WHEN** an app is packaged for a non-Headset platform without changing Embed
- **THEN** the package contains the built app and runs without network access

#### Scenario: Unembedded package of an unpublished app
- **WHEN** Embed is unchecked on a non-Headset platform and the app has no published address
- **THEN** Build is disabled and its tooltip says to publish the app first or check Embedded, with no error shown

## ADDED Requirements

### Requirement: Headset has one published immersive launch policy

Headset SHALL package only the app's canonical published HTTPS page using the existing Online immersive browser launcher and XR-entry request. It SHALL expose no Embedded, Framed or startup choice in UI, presets, saved output or packager input. No local WebView or bundled-content execution path SHALL remain. The verified source archive, signing identity and final-artifact integrity checks SHALL remain supported.

#### Scenario: Ordinary Headset package
- **WHEN** the person builds a current published app for Headset
- **THEN** the APK opens that HTTPS app directly in immersive XR using the existing Online launch path
- **AND** no executable built-app assets or local-content server are included, while the verified source inventory remains included

#### Scenario: Legacy Embedded setting
- **WHEN** a Headset project or preset contains an old Embedded value, including an explicit enabled value or the old implicit default
- **THEN** reading it neither rewrites storage nor reports an error, and its effective policy is Online plus Immersive
- **AND** an explicit settings or preset save omits that obsolete Headset choice without dropping other settings, and no Embedded input reaches the Headset target

### Requirement: Headset Build requires a live publication

Headset Build SHALL require a live canonical HTTPS publication of the app, read from the publication status the panel already shows for Publish. Without one, Build SHALL be disabled with a short message and an existing-style Go to Publish action, and the server SHALL refuse a direct Build request before any job starts, without publishing automatically or accepting a caller-provided launch URL. With one, Build SHALL package the launcher for that URL.

#### Scenario: Not published
- **WHEN** the app has no live publication at its selected route
- **THEN** Build is disabled and shows "Publish this app before building for Headset." with Go to Publish, which opens the app's Publish tab and starts no job

#### Scenario: Published
- **WHEN** the app's selected HTTPS route is live
- **THEN** no publication warning is shown and Build is available subject to existing toolchain, signing and job checks
- **AND** the package opens whatever is live at that URL, with no check that it matches the local source

#### Scenario: Request bypasses the page
- **WHEN** a Build request for an unpublished app reaches the server directly
- **THEN** it is refused with 409 before any job starts and the project is not rewritten

#### Scenario: Other platforms
- **WHEN** an app is built for Desktop, Browser or Station
- **THEN** their Embed choice and publication behavior are unchanged
