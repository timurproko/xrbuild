## ADDED Requirements

### Requirement: Headset Run settings carry controller bindings

Headset Run values SHALL carry optional `controllers`: both hands' bindings, whole, checked as a schema's bindings. The Headset block's one Run presets menu SHALL save, apply, match and reset them with the other Headset values. A binding edit SHALL save to the app's Headset Run working copy, starting from the shown bindings. Without saved bindings the section SHALL show the app's own mapping.

#### Scenario: Edit a binding
- **WHEN** the person sets the right A button to Fire on an app whose Headset Run values carry no bindings
- **THEN** the working copy carries both hands' shown bindings with `button-a` on the right hand bound to `fire`
- **AND** the Run presets menu marks Custom, and `app.json` and the controller schema store are unchanged

#### Scenario: Save and apply a preset
- **WHEN** the person saves those settings as a Headset Run preset, resets to defaults and then chooses the preset
- **THEN** Reset shows the app's own mapping, and choosing the preset shows Fire again and marks the preset chosen

#### Scenario: Invalid bindings
- **WHEN** a Headset Run value carries only one hand, an input the hand lacks, the right system button or a non-object
- **THEN** the value is refused, and Browser and Desktop values refuse `controllers` at all

### Requirement: Saved controller schemas are copied once into Headset Run presets

On the first panel start that finds a controller schema store and no copy record, the panel SHALL add a Headset Run preset for each schema the store lists, named after it, except an app's own Custom mapping and a schema whose bindings a Headset preset already carries. A taken name SHALL get a number and a full list SHALL stop the copy. The panel SHALL then write a record so the copy never runs again.

#### Scenario: First start after the change
- **WHEN** the store holds Default, Left-handed mirror, Trigger only, a user schema and one app's Custom mapping, a Headset preset carries Default's bindings and another named Trigger only carries other bindings
- **THEN** Headset Run presets gain Left-handed mirror, Trigger only 2 and the user schema, and not Default or the Custom mapping
- **AND** the existing presets keep their names, order and values

#### Scenario: Deleted copy stays deleted
- **WHEN** the person deletes a copied preset and the panel starts again
- **THEN** no preset is added

#### Scenario: No schema store
- **WHEN** the workspace has no controller schema store
- **THEN** no preset is added and no record is written

### Requirement: The next binding menu survives the first Run edit

If saving a binding edit to the app's Headset Run settings redraws the controller sections while a binding menu is open, the panel SHALL keep the menu open and usable on the same input in the same app's settings while that input remains editable.

#### Scenario: Make a second binding during the first save
- **WHEN** a person edits a binding and opens the menu for another input before the first edit finishes saving
- **THEN** the menu remains open on that input through the redraw and accepts a choice without being reopened
- **AND** a reload shows both binding edits in the app's Headset Run settings

## MODIFIED Requirements

### Requirement: Apps choose a schema and declare actions

An app's `controllerMapping` in `app.json` SHALL name its own mapping, used without Headset Run bindings; unset or naming a missing schema SHALL mean Default without rewriting the manifest. A bundled app SHALL keep its choice as a personal run setting. An app MAY declare its own actions in `controllerActions`, each with an id, a label and kind `button` or `axis`; invalid declarations SHALL be field errors naming the entry.

#### Scenario: Missing schema
- **WHEN** an app whose Headset Run values carry no bindings names a user schema that was deleted
- **THEN** its builds use Default, the build log says so, and `app.json` keeps the old id

#### Scenario: Invalid action declaration
- **WHEN** `controllerActions` has two entries with id `fire`, or one with kind `trigger`
- **THEN** the manifest reports an error naming that entry's field

#### Scenario: Bundled app choice
- **WHEN** a bundled app's personal run settings name a schema and its Headset Run values carry no bindings
- **THEN** its builds use that schema and its product manifest is unchanged

### Requirement: WebXR outputs carry the resolved mapping

WebXR previews, built pages, publications and source exports SHALL carry a resolved mapping with id, name and content revision: for Headset delivery the admitted Headset Run bindings, named after the applied preset or Custom, else the app's own mapping; for a browser preview the app's own mapping. Host app pages SHALL NOT be stamped. Stamping SHALL be idempotent and safe; logs SHALL name the mapping and warn about undeclared actions.

#### Scenario: Package carries the mapping
- **WHEN** a Headset Build is prepared for an app whose Headset Run settings came from the preset Mirror
- **THEN** its staged WebXR page and requested source include Mirror's bindings, the preset's id, the name Mirror and a revision
- **AND** the installed launcher runs only its live published page, whose mapping changes only by Publish, not by building the launcher

#### Scenario: Custom bindings
- **WHEN** the app's Headset Run settings carry bindings and no preset is applied
- **THEN** the stamped mapping has the id `custom` and the name Custom

#### Scenario: No saved bindings
- **WHEN** the app's Headset Run settings carry no bindings
- **THEN** the stamped mapping is the app's own mapping, resolved from its `controllerMapping`

#### Scenario: Name with markup
- **WHEN** a mapping's name contains `</script>`
- **THEN** the stamped page still parses and the name reads back unchanged

#### Scenario: Undeclared app action
- **WHEN** the stamped bindings bind `fire` and the app does not declare `fire`
- **THEN** the build succeeds, keeps the binding and logs a warning naming the input and `fire`

#### Scenario: Mapping edited after admission
- **WHEN** either controller is edited after an operation is admitted
- **THEN** the operation stamps both sides and the content revision it resolved at admission; a later Publish can deliver the new bindings at the same route

### Requirement: Each controller is a Settings section

The Application card SHALL group the applicable Left and Right drawings, headings and callouts inside its controller subgroup, with no preset menu of their own: the Settings header's Run presets menu covers them. Controllers SHALL be one section of Application, which becomes one of its tabs when Application is collapsed. There SHALL NOT be separate Left or Right tabs, a Controllers tab in Runtime or extra dark heading bands.

#### Scenario: Expanded controller sections
- **WHEN** Runtime is expanded on a Headset app with Controllers selected
- **THEN** Application shows applicable controller sections with one drawing and its callouts per side, without repeating a title in a dark band

#### Scenario: Compact controller tabs
- **WHEN** Runtime is compact on a Headset app with Controllers selected
- **THEN** both applicable drawings are accessible in Application below Runtime without a separate Right or Left tab
- **AND** the Settings header shows one Run presets menu and no other preset menu

#### Scenario: Running app locks binding changes
- **WHEN** the selected app is running and exposes controller mappings
- **THEN** every binding menu is disabled

#### Scenario: Host app has no controller sections
- **WHEN** controller mapping settings do not apply to the current Run platform or input
- **THEN** the controller sections are absent, while Application remains present

### Requirement: Controller data is ready before Settings first renders

The panel SHALL load and cache controller schemas and their rendering dependencies alongside project data before the first Settings render. Normal navigation SHALL show the controller drawings without an interim controller-loading section. Cold initialization SHALL use the normal page-loading lifecycle, and failed schema reads SHALL show a local actionable error without preventing project access.

#### Scenario: Cold schema read is delayed
- **WHEN** the person opens Apps and the initial schema read is delayed
- **THEN** the panel waits for that read within its normal page-loading lifecycle
- **AND** the first controller Settings render has its drawings without a Reading controller schemas state

#### Scenario: Reopen cached controller settings
- **WHEN** the person switches to an app with controller settings after project data has loaded
- **THEN** its controller content renders from the cache without another blocking read

### Requirement: Assignable mapping menus start with None

Every assignable controller mapping menu SHALL put None first. Reserved System controls SHALL remain disabled, and saved schemas and Headset Run bindings SHALL keep a None binding.

#### Scenario: Remove a mapping
- **WHEN** the person opens any assignable mapping menu and selects its first item
- **THEN** the selected binding is None and the app's Headset Run settings keep that choice
- **AND** the reserved System control cannot be assigned

## REMOVED Requirements

### Requirement: Controller presets use the Settings header menu
**Reason**: Controller bindings are Headset Run values, chosen with the Settings header's one Run presets menu; there is no controller schema selector.
**Migration**: Saved schemas are copied once into Headset Run presets; choose them from the Run presets menu.

### Requirement: Controller presets open from cached section data
**Reason**: The controller presets menu is removed; the Run presets menu has its own loading rules.
**Migration**: None.

### Requirement: The next binding menu survives the first Custom save
**Reason**: Replaced by "The next binding menu survives the first Run edit", since a binding edit now saves to the Headset Run settings.
**Migration**: None.
