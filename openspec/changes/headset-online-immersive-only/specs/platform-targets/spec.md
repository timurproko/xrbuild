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

### Requirement: Headset Build requires current publication

Headset Build SHALL require a live canonical HTTPS publication matching the current app inputs and effective declared Headset Run settings and controller mappings. Missing or outdated publication SHALL disable Build with a short message and an existing-style Go to Publish action. The server SHALL independently refuse noncurrent requests before packaging, without publishing automatically or accepting a caller-provided launch URL.

#### Scenario: Never published
- **WHEN** the app has no live publication at its selected route
- **THEN** Build is disabled and shows "Publish this app before building for Headset." with Go to Publish

#### Scenario: Published and current
- **WHEN** the selected HTTPS route is live and its recorded published snapshot matches current app inputs, effective Headset Run settings and mappings
- **THEN** no publication warning is shown and Build is available subject to existing toolchain, signing and job checks

#### Scenario: Published but changed since
- **WHEN** the route remains live but app inputs, effective Headset Run settings or mappings differ from its published snapshot
- **THEN** Build is disabled and shows "App changed since publishing. Publish again before building for Headset." with Go to Publish
- **AND** the same message is used when an old publication has no matching freshness evidence

#### Scenario: Status is not established
- **WHEN** publication status is checking, unavailable or failed, or the route is not usable HTTPS
- **THEN** Build stays disabled with the existing pending or unavailable presentation and Publish recovery action rather than claiming current publication

#### Scenario: Asynchronous publication becomes live
- **WHEN** a successful Publish is pending and its exact recorded release later becomes live with matching current inputs
- **THEN** Headset Build becomes available subject to existing gates without a second Publish or read-time storage mutation
- **AND** a requested but not live release cannot enable Build

#### Scenario: Packaging-only changes
- **WHEN** only the APK identity or package version changes without changing published content or effective Headset settings
- **THEN** a matching current publication remains current

#### Scenario: Status changes after the page was shown
- **WHEN** a direct Build request races an app change, publication replacement or unpublish
- **THEN** server admission rechecks current inputs and publication identity and refuses a mismatch without starting packaging or replacing previous output
