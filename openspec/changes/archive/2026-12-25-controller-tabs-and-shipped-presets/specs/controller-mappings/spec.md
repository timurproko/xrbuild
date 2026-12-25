## MODIFIED Requirements

### Requirement: Each controller is a Settings section

The Controllers section SHALL show Left and Right as secondary tabs when both sides apply, with one side's drawing and callouts at a time, and the browser SHALL keep the chosen side. One applicable side SHALL show alone with its heading and no tabs. The sides SHALL have no preset menu of their own: the Settings header's Run presets menu covers them. Controllers SHALL be one settings section, a tab when its card is collapsed, with no Controllers tab in Runtime or extra dark heading bands.

#### Scenario: Expanded controller sections
- **WHEN** Runtime is expanded on a Headset app with Controllers selected
- **THEN** Controllers shows Left and Right tabs with Left chosen, and only the left drawing and its callouts, without repeating a title in a dark band
- **AND** choosing Right by a click or an arrow key shows only the right drawing and its callouts

#### Scenario: Compact controller tabs
- **WHEN** Runtime is compact on a Headset app with Controllers selected
- **THEN** the Left and Right tabs stay, with the side chosen before
- **AND** the Settings header shows one Run presets menu and no other preset menu

#### Scenario: Chosen side after a reload
- **WHEN** the person chose Right and the page loads again
- **THEN** Right is still chosen and its drawing shows

#### Scenario: One applicable side
- **WHEN** the Run platform declares only one controller side
- **THEN** that side's drawing shows with its heading and no Left or Right tabs

#### Scenario: Running app locks binding changes
- **WHEN** the selected app is running and exposes controller mappings
- **THEN** every binding menu is disabled

#### Scenario: Host app has no controller sections
- **WHEN** controller mapping settings do not apply to the current Run platform or input
- **THEN** the controller sections are absent, while Application remains present

### Requirement: Saved controller schemas are copied once into Headset Run presets

On the first panel start that finds a controller schema store and no copy record, the panel SHALL add a Headset Run preset for each schema the store lists, named after it, except an app's own Custom mapping and a schema whose bindings a listed Headset preset, built-in or saved, already carries. A name any listed preset uses SHALL get a number and a full list SHALL stop the copy. The panel SHALL then write a record so the copy never runs again.

#### Scenario: First start after the change
- **WHEN** the store holds Default, Left-handed mirror, Trigger only with edited bindings, a user schema, a schema whose bindings a saved Headset preset carries and one app's Custom mapping
- **THEN** Headset Run presets gain Trigger only 2 and the user schema, and not Default, Left-handed mirror, the schema a preset carries or the Custom mapping
- **AND** the existing presets keep their names, order and values

#### Scenario: Deleted copy stays deleted
- **WHEN** the person deletes a copied preset and the panel starts again
- **THEN** no preset is added

#### Scenario: No schema store
- **WHEN** the workspace has no controller schema store
- **THEN** no preset is added and no record is written

## ADDED Requirements

### Requirement: Shipped controller schemas are built-in Headset Run presets

The Headset Run presets menu SHALL list Default, Left-handed mirror and Trigger only as built-in presets before the workspace's own, in every workspace. Each SHALL carry that shipped schema's bindings and no other value, and is never written to the preset library. A built-in preset SHALL be applied and duplicated like any preset, and SHALL NOT be renamed, overwritten, deleted, reordered or have its name taken. Browser and Desktop SHALL list no built-in presets.

#### Scenario: A workspace without a schema store
- **WHEN** a Headset app's Run presets menu opens in a workspace with no controller schema store and no saved presets
- **THEN** it lists Default, Left-handed mirror and Trigger only, and no file is written

#### Scenario: Choose a built-in preset
- **WHEN** the person chooses Left-handed mirror after changing another Headset value
- **THEN** the app's Headset Run values hold the mirror bindings alone, the other value is back to its default, and the menu marks Left-handed mirror after a reload

#### Scenario: Built-in presets cannot change
- **WHEN** a request renames, overwrites, deletes or reorders a built-in preset, or adds or renames a saved preset to a built-in name
- **THEN** the request is refused and the library is unchanged
- **AND** the menu offers no Rename, Delete or drag for a built-in preset, and Save preset does not list it as a target

#### Scenario: Duplicate a built-in preset
- **WHEN** the person duplicates Default under a new name
- **THEN** the library gains a saved preset with Default's bindings, listed after the built-in presets
