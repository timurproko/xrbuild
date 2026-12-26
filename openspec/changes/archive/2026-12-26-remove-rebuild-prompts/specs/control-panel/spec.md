## ADDED Requirements

### Requirement: Automatic rebuilds ask for nothing

The control panel SHALL show no Rebuild item in the status bar and no Rebuild needed toast, and SHALL show no Rebuilding label for background jobs. Run SHALL show its preparation step as its header status caption instead of a dialog; the progress dialog SHALL open only for a failure or from Jobs. Rebuild all in the More menu, the app menu's Rebuild, Update, Restart and the desktop setup dialog SHALL stay as they are.

#### Scenario: A setting is saved
- **WHEN** the person saves a setting after which an app's build is out of date
- **THEN** the status bar shows no Rebuild label and no toast appears; the panel rebuilds in the background

#### Scenario: Run waits on preparation
- **WHEN** the person presses Run while an app's build is out of date
- **THEN** no dialog opens, the header status names the step in one word, such as `Compiling`, and the app starts when the job ends

#### Scenario: Progress names the real step
- **WHEN** a Rebuild job builds only apps
- **THEN** its progress text names the app, such as `Build Ascendis…`, never `Build app-host…`

### Requirement: A failed background build shows one toast and one status bar item

When a background job fails, the panel SHALL show one toast with a Show log action and one status bar item, such as `Build failed`, until the person clicks it or a later job rebuilds the piece. A click SHALL start the build again.

#### Scenario: Background build fails
- **WHEN** a background build fails
- **THEN** one toast names the app with Show log, and the status bar shows `Build failed`

#### Scenario: Retry
- **WHEN** the person clicks `Build failed`
- **THEN** the item hides and the panel tries the failed pieces again without waiting for a file change

## MODIFIED Requirements

### Requirement: Publish and Build stay drawn while components are pending

While components need a rebuild, Publish and Build SHALL stay usable with no Rebuild toast, no Rebuild item and no Locked state. Each SHALL prepare what it needs in its own job and show the step in its own control; the progress dialog SHALL open only if that job fails or from Jobs.

## REMOVED Requirements

### Requirement: Rebuild stays in the status bar

### Requirement: The status bar's Rebuild follows finished rebuilds live

### Requirement: The Rebuild needed toast follows the status bar's Rebuild
