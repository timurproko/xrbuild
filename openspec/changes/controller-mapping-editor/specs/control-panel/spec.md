## ADDED Requirements

### Requirement: Controllers settings section for headset apps

An app's Settings card SHALL have a Controllers section when its platform is a Headset, and no such section otherwise. It SHALL offer the app's schema choice with the shared presets menu (Duplicate, Rename, Delete, reorder) and SHALL lock while the app runs. A built-in schema SHALL show read-only with a Duplicate action that selects the copy for this app. Deleting a schema in use SHALL say how many apps fall back to Default.

#### Scenario: Headset app
- **WHEN** an app's platform is a Headset
- **THEN** Settings shows Controllers, and choosing Desktop, Station or Browser removes it

#### Scenario: Duplicate a built-in for this app
- **WHEN** the app uses Default and the person presses Duplicate
- **THEN** a copy of Default is stored, the app uses the copy, and its callouts become editable

#### Scenario: Delete a schema in use
- **WHEN** the person deletes a schema two apps use
- **THEN** the confirmation says two apps will use Default, and after deletion they build with Default

#### Scenario: Other preset menus unchanged
- **WHEN** the Hands or Run presets menu opens
- **THEN** it keeps Save preset, Reset to defaults and Custom values as before

### Requirement: Drawn controllers with action callouts

The Controllers section SHALL show the panel's own line drawing of the left and right controllers, a front view and a small side view for trigger and grip, with one colour-coded callout per input slot. Each callout's menu SHALL list only actions of that slot's kind, including the app's declared actions. The right system button SHALL show as reserved and not editable. Edits SHALL save to the schema at once.

#### Scenario: Menus filtered by kind
- **WHEN** the app declares `fire` as a button action and `zoom` as an axis action
- **THEN** the A button's menu lists Fire and not Zoom, and the thumbstick up / down menu lists Zoom and not Fire

#### Scenario: Edit saves
- **WHEN** the person sets the right A button of a user schema to Fire and reloads the page
- **THEN** the callout shows Fire and the stored schema binds `button-a` on the right hand to `fire`

#### Scenario: System button
- **WHEN** the section shows the right controller
- **THEN** its system button callout reads "Reserved by the system" and offers no menu

#### Scenario: Undeclared action
- **WHEN** a schema binds an action this app does not declare
- **THEN** that callout shows the id with a warning mark

#### Scenario: Narrow card
- **WHEN** the card is narrower than the two halves side by side
- **THEN** the left and right controllers stack, and every callout stays reachable with its colour dot
