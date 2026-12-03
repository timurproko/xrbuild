## MODIFIED Requirements

### Requirement: Isolated development workspace launch

An explicit development command SHALL run this core with an independent copy of workspace plugins, settings, built native assets, declared installed hand-processing runtimes and projects, stored outside any Git checkout by default. It SHALL preserve source files, Git state and existing panels, refuse Update in snapshot mode, and keep development settings and generated state local without automatic write-back.

#### Scenario: Existing workspace with installed integrations
- **WHEN** an isolated development panel is launched using an existing workspace
- **THEN** copied plugin/project entries and compatible installed assets are discoverable, and settings writes affect only the snapshot

#### Scenario: Unsafe destination or links
- **WHEN** the destination overlaps its source or preparation encounters outside/cyclic filesystem links
- **THEN** preparation refuses without changing the source or replacing an existing snapshot

#### Scenario: Another panel is running
- **WHEN** the selected port is occupied
- **THEN** the development command refuses without stopping, switching or opening that panel

#### Scenario: Update requested
- **WHEN** Update is requested from a snapshot panel
- **THEN** it refuses before fetching, pulling or rebuilding either repository and directs the developer to explicit snapshot refresh

#### Scenario: Default snapshot location
- **WHEN** the development command runs without a snapshot location
- **THEN** it uses one snapshot per checkout under the user's home, outside Git, so plugins that refuse runtimes inside a repository run normally

#### Scenario: Snapshot inside a checkout
- **WHEN** an explicit snapshot location lies inside a Git checkout
- **THEN** the command still runs and warns that such plugins will not run there, naming the default location

## ADDED Requirements

### Requirement: Panel feedback conventions

Dialog progress SHALL follow the title as (42%), (2/5) or a running time, never inside the description. Toasts SHALL stay above scrollbars and just above the status bar. Icon buttons SHALL distinguish busy (disabled), spinning and disabled states independently, so a quick refresh need not spin. Unchecked checkboxes SHALL show a visible outline that still lets hover read clearly.

#### Scenario: Progress in a dialog
- **WHEN** an install or update step reports progress
- **THEN** the dialog title reads like "Install prerequisites (42%)" and the description names only the step

#### Scenario: Toast over a scrolled list
- **WHEN** a toast appears while a scrollbar overlay or the status bar is visible
- **THEN** the toast is drawn in front of the scrollbar and sits above the status bar

#### Scenario: Refreshing presets
- **WHEN** the preset menu refreshes its list
- **THEN** its icon does not spin, while setup refresh buttons spin only while checking
