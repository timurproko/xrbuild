# controller-mappings Specification

## Purpose

Describes controller mapping schemas: the workspace store with built-in and user schemas, each app's schema choice
and its own declared actions, how a build fixes the resolved mapping into the app, and how the runtime applies it.

## Requirements

### Requirement: Workspace controller mapping schemas

The panel SHALL keep controller mapping schemas in a workspace store with a revision. Three built-in schemas, Default, Left-handed mirror and Trigger only, SHALL always exist and SHALL NOT be renamed, edited or deleted. User schemas SHALL be created only by duplicating a schema, and SHALL be renamable, editable, reorderable and deletable. A change made against an older revision SHALL be refused.

#### Scenario: Duplicate a built-in
- **WHEN** the person duplicates Default
- **THEN** a user schema named "Default copy" with Default's bindings is stored and Default is unchanged

#### Scenario: Built-in is read-only
- **WHEN** a request renames, edits or deletes a built-in schema
- **THEN** it is refused and the store is unchanged

#### Scenario: Stale revision
- **WHEN** two pages read the store and both save an edit
- **THEN** the second save is refused as changed, and nothing it sent is written

#### Scenario: Invalid store file
- **WHEN** the store file is not valid
- **THEN** reads report the file as invalid, built-in schemas stay usable and the file is not rewritten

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

An app SHALL choose a schema with `controllerMapping` in `app.json`; unset or naming a missing schema SHALL mean Default without rewriting the manifest. A bundled app SHALL keep its choice as a personal run setting. An app MAY declare its own actions in `controllerActions`, each with an id, a label and kind `button` or `axis`; invalid declarations SHALL be field errors naming the entry.

#### Scenario: Missing schema
- **WHEN** an app names a user schema that was deleted
- **THEN** its builds use Default, the build log says so, and `app.json` keeps the old id

#### Scenario: Invalid action declaration
- **WHEN** `controllerActions` has two entries with id `fire`, or one with kind `trigger`
- **THEN** the manifest reports an error naming that entry's field

#### Scenario: Bundled app choice
- **WHEN** the person chooses a schema for a bundled app
- **THEN** the choice is saved in that app's personal run settings and its product manifest is unchanged

### Requirement: WebXR outputs carry the resolved mapping

Compatible WebXR previews, staged built pages, publications and source exports SHALL carry the app's independently resolved controller mapping, id, name and content revision. A mapping SHALL NOT be embedded as a portable Run preset value. Host app pages SHALL NOT be stamped. Stamping SHALL be idempotent and safe; delivery logs SHALL identify the schema and warn about undeclared actions.

#### Scenario: Package carries the mapping
- **WHEN** a Headset Build is prepared for an app using a user schema
- **THEN** its staged WebXR page and requested source include the applicable mapping, id, name and revision
- **AND** the installed launcher runs only its live published page, whose mapping changes only by Publish, not by building the launcher

#### Scenario: Name with markup
- **WHEN** a schema's name contains `</script>`
- **THEN** the stamped page still parses and the name reads back unchanged

#### Scenario: Undeclared app action
- **WHEN** a schema binds `fire` and the app does not declare `fire`
- **THEN** the build succeeds, keeps the binding and logs a warning naming the input and `fire`

#### Scenario: Mapping edited after admission
- **WHEN** either controller is edited under the same schema id after an operation is admitted
- **THEN** the operation stamps both sides and the content revision it resolved at admission; a later Publish can deliver the new revision at the same route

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

### Requirement: Controller presets use the Settings header menu

For an app with controller mapping settings, the panel SHALL place one icon-only controller presets control in the Settings card header immediately before its collapse chevron. That menu SHALL be the only schema selector. The content SHALL contain no Schema dropdown, Duplicate button or built-in read-only instructional text. Preset context menus SHALL offer Rename, Duplicate and Delete; the shipped defaults are ordinary editable presets that the presets menu can restore.

#### Scenario: Choose a schema from the header
- **WHEN** the person opens controller settings and chooses Trigger only from the header presets icon
- **THEN** the app's saved schema becomes Trigger only and both controller drawings reflect its bindings
- **AND** no separate schema selector or Duplicate button appears in the content

#### Scenario: Duplicate through the context menu
- **WHEN** the person opens the Default schema's context menu in the header presets menu and chooses Duplicate
- **THEN** an editable copy is created and available for selection from that menu
- **AND** that context menu offers Rename, Duplicate and Delete
- **AND** the content does not show read-only instructional text

#### Scenario: Collapsed settings retain access to presets
- **WHEN** the Settings card is collapsed and the person opens its controller presets icon
- **THEN** the preset menu is available without expanding the settings content
- **AND** operating the presets control does not toggle the collapse state

#### Scenario: Running app locks schema changes
- **WHEN** the selected app is running and has controller mapping settings
- **THEN** the header controller presets control and binding edits are disabled

#### Scenario: Host app has no controller presets control
- **WHEN** the selected app has no controller mapping settings
- **THEN** the Settings card does not show a controller presets icon

### Requirement: Controller presets open from cached section data

The controller presets menu SHALL use the schemas already loaded for its settings section before the first click. Opening the icon SHALL synchronously show the available preset rows, without a loading state, while refreshing remote changes in the background.

#### Scenario: Refresh is slower than the first click
- **WHEN** the section has loaded its schemas and a background refresh remains pending as the person opens the presets icon
- **THEN** the menu immediately shows the cached presets with their selected state
- **AND** no Loading presets row is shown

### Requirement: Each controller is a Settings section

The panel SHALL render Left controller and Right controller as sibling Settings sections with the same title styling as the app's other sections. Expanded Settings SHALL stack them; compact Settings SHALL present them as separate header tabs alongside the app's other section tabs. The extra dark controller heading bands and the combined Controllers section title SHALL be absent. Both sections SHALL share the controller preset selection.

#### Scenario: Expanded controller sections
- **WHEN** Settings is expanded for a headset app
- **THEN** Left controller and Right controller are stacked sections with one drawing and its callouts each
- **AND** neither drawing repeats its title in a dark band

#### Scenario: Compact controller tabs
- **WHEN** the person collapses Settings and selects Right controller
- **THEN** its tab shows the right drawing and callouts while the left section is hidden
- **AND** the header preset icon remains available for both controller sections

### Requirement: Controller data is ready before Settings first renders

The panel SHALL load and cache controller schemas and their rendering dependencies alongside project data before the first Settings render. Normal navigation SHALL show the controller drawings and preset icon without an interim controller-loading section. Cold initialization SHALL use the normal page-loading lifecycle, and failed schema reads SHALL show a local actionable error without preventing project access.

#### Scenario: Cold schema read is delayed
- **WHEN** the person opens Apps and the initial schema read is delayed
- **THEN** the panel waits for that read within its normal page-loading lifecycle
- **AND** the first controller Settings render has its drawings and preset icon without a Reading controller schemas state

#### Scenario: Reopen cached controller settings
- **WHEN** the person switches to an app with controller settings after project data has loaded
- **THEN** its controller content and seeded preset icon render from the cache without another blocking read

### Requirement: Controller callouts group related inputs

Each controller's callouts SHALL group thumbstick up/down, left/right and press first, then its upper and lower face buttons, then Menu or System, Trigger and Grip. Input colours, bindings and drawing controls SHALL stay associated by control identity after reordering, without connector lines.

#### Scenario: Colour-grouped left and right controllers
- **WHEN** the person views either controller
- **THEN** its three purple thumbstick rows precede the two cyan face-button rows, followed by Menu or System, Trigger and Grip
- **AND** each row still selects its corresponding drawing control without a connector line

### Requirement: Assignable mapping menus start with None

Every assignable controller mapping menu SHALL put None first. Reserved System controls SHALL remain disabled, and user presets and per-app Custom mappings SHALL preserve saved bindings through lazy migration.

#### Scenario: Remove a mapping
- **WHEN** the person opens any assignable mapping menu and selects its first item
- **THEN** the selected binding is None and the saved preset or Custom mapping retains that choice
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
