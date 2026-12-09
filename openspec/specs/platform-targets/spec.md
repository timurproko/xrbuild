# platform-targets Specification

## Purpose

Defines how platform packagers consume verified read-only built and optional source trees through the shared delivery pipeline, keeping package content independent of author and plugin source folders.

## Requirements

### Requirement: Platform packagers are pipeline targets

Every platform packager SHALL implement the target contract, receive only verified read-only staged trees and write only to its output folder.

#### Scenario: Station package
- **WHEN** the person builds a station package
- **THEN** its content comes only from the verified staged tree

### Requirement: Staged source tree for targets

A target SHALL be able to request the staged source tree as a second read-only input, built by the same stages as the source export.

#### Scenario: Headset app with embedded source
- **WHEN** the person builds a headset package for an app
- **THEN** the package embeds the same app source that a source export of that app contains

### Requirement: Embed option per platform

Every package platform SHALL offer an Embed setting, checked by default. When checked, the package SHALL contain the built app and run it locally. When unchecked, the package SHALL open the app's published address, and Build SHALL be refused before a job starts while the app has no published address.

#### Scenario: Default package

- **WHEN** an app is packaged for any platform without changing Embed
- **THEN** the package contains the built app and runs without network access

#### Scenario: Unembedded package of an unpublished app

- **WHEN** Embed is unchecked and the app has no published address
- **THEN** Build is disabled and its tooltip says to publish the app first or check Embedded, with no error shown

### Requirement: Hosted hand targets expose reconstructable output

A hosted Hand target SHALL provide a reviewed format adapter that reconstructs its actual final installed namespace for closure reconciliation before publication. Expected paths and SHA-256 SHALL derive from verified inputs, not a target-supplied success receipt. Targets without supported reconstruction SHALL refuse with actionable migration guidance before producing a purportedly complete Hand package.

#### Scenario: Portable folder ZIP
- **WHEN** a Desktop Hand target creates its final ZIP
- **THEN** readback of that ZIP accounts for every expected installed path and file hash before versioned publication

#### Scenario: Hashed container names
- **WHEN** a target stores payloads under hashed container names or a format-native weaker digest
- **THEN** its adapter reconstructs the destination path map and independently checks the installed bytes with closure SHA-256

#### Scenario: Ambiguous container metadata
- **WHEN** a container has conflicting path records, duplicate destinations, unsafe paths or an unreadable member
- **THEN** the target fails with a bounded diagnostic and leaves earlier published output intact

#### Scenario: Legacy Hand target lacks an adapter
- **WHEN** a previous-contract hosted Hand target cannot reconstruct its final hand payload
- **THEN** Build refuses with target-update guidance instead of treating staged bytes or a warning as final package acceptance

#### Scenario: Existing unrelated target
- **WHEN** a non-Hand compatibility target or a web-only target uses its existing supported delivery path
- **THEN** this hosted Hand contract does not impose native payloads or remove its existing integrity checks

### Requirement: Headset input settings

An app SHALL carry a headset setting for Hands and Controllers, both on when unset, shown as checkboxes in the headset Build tab. Headset packages and publications of headset apps SHALL stamp both values into the page for the runtime. Host targets SHALL NOT read or stamp it.

#### Scenario: Default headset build
- **WHEN** a headset app with no headset setting is built
- **THEN** the Build tab shows Hands and Controllers checked and the page declares both inputs on

#### Scenario: Controllers turned off
- **WHEN** the author unchecks Controllers for a headset app
- **THEN** the app's headset setting stores controllers off and the next headset build declares controllers off

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no headset input declaration

### Requirement: Headset hand ray setting

An app SHALL carry a headset Hand ray setting, off unless set to `true`, shown as a checkbox in the headset Build tab
and disabled while Hands is off. Headset packages and publications SHALL stamp it with the declared hands and
controllers inputs; it SHALL be on in the runtime only with hands on. Host targets SHALL NOT read or stamp it.

#### Scenario: Default headset build
- **WHEN** a headset app with no Hand ray setting is built
- **THEN** the Build tab shows Hand ray unchecked and the page declares the hand ray off

#### Scenario: Hand ray turned on
- **WHEN** the author checks Hand ray for a headset app
- **THEN** the app's headset setting stores `handRay: true` and the next headset build declares the hand ray on

#### Scenario: Hands off
- **WHEN** a headset app stores `handRay: true` and turns Hands off
- **THEN** the Hand ray checkbox is disabled and the runtime does not point with hands

#### Scenario: Invalid value
- **WHEN** an app's `headset.handRay` is not a boolean
- **THEN** manifest validation reports `headset.handRay` and the app is not built

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no hand ray declaration
