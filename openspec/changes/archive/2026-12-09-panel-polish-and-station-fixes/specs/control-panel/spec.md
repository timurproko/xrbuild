## ADDED Requirements

### Requirement: Development preparation failure can be read and closed

When development preparation fails, the browser SHALL show the failure in a progress dialog with the real error and a copyable log, closable by its corner button or Escape. After closing, the preparation card SHALL show the failure and a button that reopens the dialog.

#### Scenario: Closing the failure
- **WHEN** preparation fails and the person closes the dialog
- **THEN** the card reads Preparation failed with the reason and offers Show log, which opens the same dialog again

#### Scenario: Fresh worktree
- **WHEN** a development panel starts in a fresh worktree whose native libraries are missing
- **THEN** preparation installs them before building instead of failing on their absence

### Requirement: The project list waits for projects

The Apps page SHALL NOT show an empty project list while projects are loading. While the panel is briefly unavailable on first load it SHALL retry for up to 30 seconds, and when projects cannot be loaded it SHALL say why and offer Retry.

#### Scenario: Slow first load
- **WHEN** the project list takes several seconds to load
- **THEN** no empty-list state shows in the meantime

#### Scenario: Load fails
- **WHEN** the projects cannot be loaded
- **THEN** the sidebar shows Projects could not be loaded with the reason and a Retry button

### Requirement: Plugin changes show that they are applying

A plugin settings, configuration or enable change that takes longer than 300 ms SHALL show a spinner at the right of that plugin's settings heading until it is applied, on the Plugins page and in app Settings. Saving plugin settings SHALL work on both pages.

#### Scenario: Switching a hand library
- **WHEN** the person switches a hand tracking library and the plugin services take seconds to reload
- **THEN** a spinner shows at the right of that plugin's heading until the change is applied

#### Scenario: Quick change
- **WHEN** a plugin change applies within 300 ms
- **THEN** no spinner flashes

### Requirement: Run waits for a plugin services update

Run and preview SHALL wait up to 60 seconds for a plugin services update or a rebuild being prepared to finish, then start, instead of refusing while the update runs.

#### Scenario: Run right after a plugin change
- **WHEN** the person presses Run while a plugin setting change is still reloading plugin services
- **THEN** the run starts once the update finishes, without a Plugin services are being updated error

### Requirement: A run shows the package version

A run SHALL report the same app version the Build tab shows for the selected platform's package, and the platform plugin's version when no packager is available.

#### Scenario: Loading screen version
- **WHEN** an app runs on a platform whose package version is 0.1.6
- **THEN** its loading screen shows v0.1.6

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL always show a More button with vertical dots at its far left, before Restart, Update and Rebuild. It SHALL open a menu of advanced actions holding Rebuild all, disabled with its reason while a rebuild cannot start. The header menu SHALL NOT offer Rebuild all.

#### Scenario: Rebuilding everything
- **WHEN** the person opens More and chooses Rebuild all
- **THEN** a full rebuild starts as it did from the header menu

#### Scenario: Restart needed
- **WHEN** a restart, update or rebuild is needed
- **THEN** its label appears after the More button, which stays in place

### Requirement: Publish answers its click at once

Publish and Update SHALL become disabled with a Preparing spinner after them as soon as they are clicked, until the publish question opens or the attempt ends, and a second click SHALL do nothing meanwhile. While the publisher is being checked the button SHALL keep its name, disabled, with Checking on the spinner after it.

#### Scenario: Slow release list
- **WHEN** reading the publisher's release list takes several seconds after Publish is clicked
- **THEN** Publish is disabled with a spinner during that time and the question then opens

#### Scenario: Publisher being checked
- **WHEN** the selected publisher is being checked
- **THEN** the button still reads Publish, disabled, with a spinner after it

### Requirement: A plugin can start disabled

A plugin manifest MAY set `enabledByDefault` to false. Such a plugin SHALL be disabled until the user enables it, SHALL stay enabled once enabled, and SHALL be disabled again when the user disables it. Every other plugin SHALL keep starting enabled.

#### Scenario: New workspace
- **WHEN** a workspace has no preference for a plugin declared off by default
- **THEN** the Plugins page lists it disabled and its providers and publishers are inactive

#### Scenario: Enabled by the user
- **WHEN** the user enables that plugin
- **THEN** it stays enabled across restarts until the user disables it
