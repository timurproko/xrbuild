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

### Requirement: Headset declared Run selections survive fixed packaging

Headset SHALL retain the shared declared Run fields and presets: Input with Hands and Controllers, Controller models ordered Off/Realistic/Simple ray, and Hand ray. LEFT/RIGHT mapping tabs SHALL keep their declared visibility. Effective selected-preset or Custom settings and mappings SHALL reach the published page launched by the package. Content and startup policy SHALL NOT become Run parameters or alter preset comparison.

#### Scenario: Preset round trip
- **WHEN** the person saves, reloads, edits or applies a Headset preset
- **THEN** declared values, defaults, Custom comparison, summary chips, conditional fields and LEFT/RIGHT mapping behavior remain as delivered by the shared Run declaration
- **AND** there is no Embedded or startup field or chip

#### Scenario: Defaults and conditional fields
- **WHEN** a Headset app has no explicit input, model or ray settings
- **THEN** Hands and Controllers are enabled, Controller models defaults to Realistic and Hand ray defaults off
- **AND** model choices are ordered Off, Realistic, Simple ray; models appear only with Controllers and Hand ray only with Hands, preserving hidden values

#### Scenario: Mapping bindings change under the same schema ID
- **WHEN** a selected mapping's resolved bindings change while its saved ID stays the same
- **THEN** the app requires republishing before Headset Build and the next published page carries the changed bindings

#### Scenario: Published settings match the package
- **WHEN** the person publishes and builds with a selected Headset preset or Custom settings
- **THEN** the launched published page receives those effective input, controller-model, hand-ray and controller-mapping values
- **AND** changing those values after publication requires publishing again, never silently packaging different settings from the live page
