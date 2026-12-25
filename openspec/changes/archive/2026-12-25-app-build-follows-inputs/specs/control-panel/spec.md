## ADDED Requirements

### Requirement: App browser builds count as current by their inputs

An app's browser build SHALL count as current by a content fingerprint of its build inputs recorded in its build receipt, not by the saved time of its manifest. The inputs SHALL be the app's files except the build output, node_modules, core copy backups and git-ignored state; the manifest without launch-only fields; and the workspace package files. Run, preview, Build, Publish, export and Rebuild SHALL use this one check.

#### Scenario: Launch-only setting saved
- **WHEN** a person changes a Run setting, switches the Platform tab or builds a package, and nothing else changed since the last build
- **THEN** the app's build stays current and Rebuild is not offered for it

#### Scenario: Same bytes rewritten
- **WHEN** app.json is rewritten with the same content, as a git checkout or stash does
- **THEN** the app's build stays current

#### Scenario: Source edited
- **WHEN** an app file that is not git-ignored changes after the build
- **THEN** the build is out of date, and the Rebuild reason names the file

#### Scenario: Bundled setting changed
- **WHEN** componentLibraries, componentSettings or any manifest field not known to be launch-only changes
- **THEN** the build is out of date, and the Rebuild reason names the setting

#### Scenario: Package files changed
- **WHEN** the app's package.json or the workspace's package.json or pnpm-workspace.yaml changes
- **THEN** the build is out of date

#### Scenario: Receipt from before fingerprints
- **WHEN** a receipt records no fingerprint and its entry and output digest still match
- **THEN** the build counts as current and the receipt is rewritten with the fingerprint, so no app rebuilds only because of the upgrade

### Requirement: Launch-only manifest fields

A manifest field SHALL be left out of an app's build inputs only when the code shows it reaches the app at launch, packaging or publication and never the bundler. A field not known to be launch-only SHALL stay an input.

#### Scenario: Unknown field
- **WHEN** a manifest field is not on the launch-only list
- **THEN** changing it makes the build out of date

### Requirement: App Rebuild installs only what changed

An app's Rebuild SHALL run the package install only when the workspace package graph changed, a core copy was refreshed or an app's local `file:` dependency changed since the last install.

#### Scenario: Source-only rebuild
- **WHEN** Rebuild runs for an app whose package files and local dependencies are unchanged
- **THEN** Rebuild runs the app's build without installing packages

#### Scenario: Local dependency changed
- **WHEN** the files of a `file:` dependency of the app changed since the last install
- **THEN** Rebuild installs packages before building

### Requirement: Native plugin freshness compares content

A native plugin SHALL count as current when the content fingerprint of its sources equals the one its last successful build recorded. A plugin whose last build recorded none SHALL be judged by file times until it is built again.

#### Scenario: Plugin source rewritten with the same bytes
- **WHEN** a plugin source file is saved or checked out again with identical content
- **THEN** the plugin stays current

#### Scenario: Plugin source edited
- **WHEN** a plugin source file's content changes after its build
- **THEN** the plugin is outdated
