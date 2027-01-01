# controller-mappings Specification

## Purpose

Describes controller mapping schemas: the workspace store with built-in and user schemas, each app's schema choice
and its own declared actions, how a build fixes the resolved mapping into the app, and how the runtime applies it.

## Requirements

### Requirement: Schema bindings use controller inputs and actions

A schema SHALL bind, per hand, only inputs that hand has to a core action or an app action id. The right controller's system button SHALL NOT be an input. Core actions SHALL be press, grab, step value up and down, recenter panel, move panel nearer and farther, and none; there SHALL be no back or menu action.

#### Scenario: Input the hand lacks
- **WHEN** a schema binds the A button on the left hand
- **THEN** the schema is refused with the path of that binding

#### Scenario: Right system button
- **WHEN** a schema binds the right controller's `menu` input
- **THEN** the schema is refused with the path of that binding

#### Scenario: Any well-formed app action id
- **WHEN** a schema binds a button to `fire`, which no core action uses
- **THEN** the schema is accepted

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

### Requirement: The runtime applies the baked mapping at start

At start the runtime SHALL apply a baked mapping before the first headset frame and expose the baked schema's id, name and revision. An invalid baked mapping SHALL be ignored with one warning, keeping the default. Without a baked mapping the default SHALL equal the Default schema. A mapping the app sets later SHALL replace the baked one.

#### Scenario: Baked mapping applied
- **WHEN** an app built with Trigger only enters a headset session
- **THEN** squeeze does nothing and trigger presses the ray target

#### Scenario: Invalid baked mapping
- **WHEN** the baked mapping names an input the hand lacks
- **THEN** the runtime logs one warning and uses the default mapping

#### Scenario: App replaces it
- **WHEN** an app with a baked mapping calls `setControllerMapping`
- **THEN** the new mapping applies from the next frame

### Requirement: Each controller is a Settings section

The Controllers section SHALL show Left and Right as secondary tabs when both sides apply, with one side's drawing and callouts at a time, and the browser SHALL keep the chosen side. One applicable side SHALL show alone with its heading and no tabs. The sides SHALL have no preset menu of their own: the Settings header's Run presets menu covers them. Controllers SHALL be one settings section titled Controller, a tab when its card is collapsed, with no other such tab or dark heading band.

#### Scenario: Expanded controller sections
- **WHEN** Runtime is expanded on a Headset app with Controllers selected
- **THEN** the section's heading reads Controller, and it shows Left and Right tabs with Left chosen, and only the left drawing and its callouts, without repeating a title in a dark band
- **AND** choosing Right by a click or an arrow key shows only the right drawing and its callouts

#### Scenario: Compact controller tabs
- **WHEN** Runtime is compact on a Headset app with Controllers selected
- **THEN** the section's tab reads Controller, and the Left and Right tabs stay, with the side chosen before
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

### Requirement: Controller data is ready before Settings first renders

The panel SHALL load and cache controller schemas and their rendering dependencies alongside project data before the first Settings render. Normal navigation SHALL show the controller drawings without an interim controller-loading section. Cold initialization SHALL use the normal page-loading lifecycle, and failed schema reads SHALL show a local actionable error without preventing project access.

#### Scenario: Cold schema read is delayed
- **WHEN** the person opens Apps and the initial schema read is delayed
- **THEN** the panel waits for that read within its normal page-loading lifecycle
- **AND** the first controller Settings render has its drawings without a Reading controller schemas state

#### Scenario: Reopen cached controller settings
- **WHEN** the person switches to an app with controller settings after project data has loaded
- **THEN** its controller content renders from the cache without another blocking read

### Requirement: Controller callouts group related inputs

Each controller's callouts SHALL group thumbstick up/down, left/right and press first, then its upper and lower face buttons, then Menu or System, Trigger and Grip. Input colours, bindings and drawing controls SHALL stay associated by control identity after reordering, without connector lines.

#### Scenario: Colour-grouped left and right controllers
- **WHEN** the person views either controller
- **THEN** its three purple thumbstick rows precede the two cyan face-button rows, followed by Menu or System, Trigger and Grip
- **AND** each row still selects its corresponding drawing control without a connector line

### Requirement: Assignable mapping menus start with None

Every assignable controller mapping menu SHALL put None first. Reserved System controls SHALL remain disabled, and saved schemas and Headset Run bindings SHALL keep a None binding.

#### Scenario: Remove a mapping
- **WHEN** the person opens any assignable mapping menu and selects its first item
- **THEN** the selected binding is None and the app's Headset Run settings keep that choice
- **AND** the reserved System control cannot be assigned

### Requirement: Illustration details and interaction stay focused on controls

Both controller illustrations SHALL omit decorative edge ovals, strap tabs and side diamonds while retaining continuous outlines. A drawing control SHALL toggle its own mapping menu; hover, focus and open state SHALL use a subtle fill of that control's colour, with transparent idle state.

#### Scenario: Toggle the same control
- **WHEN** the person clicks a drawing control twice
- **THEN** its mapping menu opens and then closes without opening another control
- **AND** the active shape uses approximately 15 percent own-colour fill and returns to transparent when idle

#### Scenario: Inspect either hand
- **WHEN** the person views either controller illustration
- **THEN** the specified decorations are absent and its handle outline remains continuous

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

### Requirement: The next binding menu survives the first Run edit

If saving a binding edit to the app's Headset Run settings redraws the controller sections while a binding menu is open, the panel SHALL keep the menu open and usable on the same input in the same app's settings while that input remains editable.

#### Scenario: Make a second binding during the first save
- **WHEN** a person edits a binding and opens the menu for another input before the first edit finishes saving
- **THEN** the menu remains open on that input through the redraw and accepts a choice without being reopened
- **AND** a reload shows both binding edits in the app's Headset Run settings

### Requirement: Read-only workspace controller mapping store

The panel SHALL read controller mapping schemas from a workspace store with a revision, and SHALL NOT write it. The revision SHALL be a hash of the store's bytes. Three built-in schemas, Default, Left-handed mirror and Trigger only, SHALL always be listed. No panel route SHALL create, duplicate, rename, edit, reorder or delete a schema, or store an app's Custom mapping; the store is changed only by its owner, and a changed file is read again at the next preview load or build.

#### Scenario: Shipped presets without a store
- **WHEN** the workspace has no controller mapping store
- **THEN** the panel lists Default, Left-handed mirror and Trigger only, and creates no file

#### Scenario: Stored schemas are read as written
- **WHEN** the store holds a user schema
- **THEN** the panel lists it with its bindings, and the store's bytes are unchanged after every read

#### Scenario: Write routes are not served
- **WHEN** a request duplicates, renames, edits, reorders, deletes, saves or resets a schema through the panel
- **THEN** the panel does not serve the request, and the store is unchanged

#### Scenario: Invalid store file
- **WHEN** the store file is not valid
- **THEN** reads report the file as invalid, the built-in schemas stay listed, and the file is not rewritten

#### Scenario: Store changed by its owner
- **WHEN** the owner edits the store file between two preview loads
- **THEN** the second load shows the edited bindings

### Requirement: Shipped controller schemas are built-in Headset Run presets

Headset Run SHALL list Default, Left-handed mirror and Trigger only before saved presets on a fresh workspace. Shipped values carry only controller bindings. Saving to a shipped preset SHALL keep its identity, name and position, store only a workspace override and leave the shipped values intact. The menu SHALL allow restoring the shipped values without removing the row. Browser and Desktop have no built-in Run presets.

#### Scenario: A workspace without a schema store
- **WHEN** a Headset app's Run presets menu opens in a workspace with no controller schema store and no saved presets
- **THEN** it lists Default, Left-handed mirror and Trigger only, and no file is written

#### Scenario: Choose a built-in preset
- **WHEN** the person chooses an unmodified Left-handed mirror after changing another Headset value
- **THEN** the app's Headset Run values hold the mirror bindings alone, the other value is back to its default, and the menu marks Left-handed mirror after a reload

#### Scenario: Save over a shipped preset
- **WHEN** the person chooses Default in Save to and saves the current Headset Run values
- **THEN** the menu still lists one Default at the same position, using the saved workspace values after a reload or an XR Build update
- **AND** applying Default copies the saved values to the app's Headset Run settings without editing the shipped preset or controller schema store

#### Scenario: Restore a shipped preset
- **WHEN** the person uses Restore shipped preset from the overridden Default row's context menu
- **THEN** the workspace override is removed and the row at that position again applies the shipped bindings
- **AND** existing app working settings remain unchanged until the person applies a choice

#### Scenario: Built-in presets cannot change
- **WHEN** a request renames a shipped preset, deletes an unmodified shipped preset, or adds or renames a saved preset to a shipped name
- **THEN** the request is refused and the library is unchanged
- **AND** the row does not offer Rename or Delete

#### Scenario: Duplicate a built-in preset
- **WHEN** the person duplicates Default under a new name
- **THEN** the library gains a saved preset with the values currently offered by Default

#### Scenario: Reorder mixed Headset presets
- **WHEN** a reorder names all current presets exactly once at the expected library revision
- **THEN** the menu keeps that order across reads without writing the working settings or changing any preset's values
