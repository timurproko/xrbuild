## ADDED Requirements

### Requirement: Run preset names are visible

A new or renamed Run preset name SHALL contain at least one visible character after trimming, besides the existing length and control-character rules. Whitespace, format characters and combining marks alone SHALL be refused, and the operation a library edit performs SHALL be the one its checked request named.

#### Scenario: Zero-width name
- **WHEN** a person saves or renames a Run preset to a name made only of zero-width or other invisible characters
- **THEN** the edit is refused with the name rule and the library and its revision stay unchanged

#### Scenario: Stored name from before the rule
- **GIVEN** the library already holds a preset whose name fails the visible-character rule
- **WHEN** the library is read
- **THEN** it loads and that preset can still be applied, renamed or deleted

#### Scenario: Edit object changed during a pending call
- **WHEN** a caller changes the action of its edit object after submitting a library edit
- **THEN** the store performs the action it checked, not the changed one

### Requirement: Replaced app folder Run settings reset

When an app's Run documents belong to another folder that used the same name, the refusal SHALL name the document's workspace path. An explicit Reset SHALL replace only those foreign documents, each at its current revision, leaving this folder's own documents, unreadable documents and the preset library untouched.

#### Scenario: Recreated app folder
- **GIVEN** an app folder was deleted and a new folder was created under the same name
- **WHEN** its Run settings are read
- **THEN** the panel refuses with 409, names the document's path and Settings offers Reset Run settings

#### Scenario: Reset a replaced folder
- **WHEN** the person confirms Reset Run settings for that app while it is stopped
- **THEN** its working copy becomes empty and owned by the new folder, its Run platform and Debug overlay read as a new app's, and the library is unchanged

#### Scenario: Nothing to reset
- **WHEN** Reset is requested for an app whose documents all belong to it or are missing
- **THEN** it is refused and nothing is written

### Requirement: Debug library changes refresh Run settings

A successful change to the Debug layout library SHALL tell open panel pages to read their Run settings again, so a Run, Build, Export or Publish started afterwards carries a receipt with the current Debug library revision.

#### Scenario: Run after a Debug library edit
- **GIVEN** the Apps page shows a Desktop app's Run settings
- **WHEN** another page creates, renames or deletes a Debug layout and the person then presses Run
- **THEN** the page has read the settings again and the run is admitted without a stale-settings refusal

### Requirement: Publish checks its destination first

Publish SHALL refuse a destination that is not set up before it admits Run settings, so the person sees the configuration problem rather than a stale-settings refusal.

#### Scenario: Unconfigured destination with stale settings
- **WHEN** Publish is requested with an outdated settings receipt for a destination that is not set up
- **THEN** the refusal names the destination configuration

### Requirement: Debug overlay Off precedes a new layout selection

When an edit chooses Debug layouts after none were shown while the saved overlay is On, the panel SHALL save Off before the selection. When an edit empties the selection, a stale local revision on the Off write SHALL be retried, so no accepted state has a reselection with the overlay On.

#### Scenario: Selection write refused after Off
- **GIVEN** the saved overlay is On with no shown layout
- **WHEN** an edit choosing a layout is refused after the overlay was saved Off
- **THEN** the overlay stays Off and the selection is unchanged

#### Scenario: Concurrent local write while emptying
- **WHEN** the last layout is removed while another write changes the app-local revision
- **THEN** the overlay is still saved Off before the edit is answered

### Requirement: Running app locks Run presets and hand timeline follows Start

While an app runs, its Run presets button SHALL be disabled with a reason. The console's Run with hand timeline SHALL be disabled with the same Start blocker that disables Start. The post-Save Apply SHALL be skipped only when an edit of the app's values is queued.

#### Scenario: Run presets while running
- **WHEN** the selected app runs
- **THEN** its Run presets button is disabled with a tooltip asking to stop the app, and becomes enabled after Stop

#### Scenario: Hand timeline with an unavailable screen
- **WHEN** the app's saved screen is not available
- **THEN** Run with hand timeline is disabled with the Start blocker's reason and sends no request

#### Scenario: Save preset while a non-value write is queued
- **WHEN** a person saves a preset while only an overlay or library write is queued
- **THEN** the saved preset is applied afterwards and shown as the selection

#### Scenario: Another client edits between Save and Apply
- **WHEN** another client writes the app's values after Save landed and before its Apply
- **THEN** the Apply is refused as stale, no error is shown and the other client's values stay
