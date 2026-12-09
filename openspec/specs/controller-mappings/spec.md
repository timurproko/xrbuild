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

Every output of a WebXR app, its Headset package, preview, publication and source export, SHALL carry the mapping of its resolved schema in its page, together with the schema's id, name and a content revision. Host apps SHALL NOT be stamped. Stamping SHALL be idempotent and safe for any schema name. The job log SHALL name the schema and warn about bindings to actions the app does not declare.

#### Scenario: Package carries the mapping
- **WHEN** a Headset package is built for an app using a user schema
- **THEN** the package's page carries that schema's mapping, id, name and revision

#### Scenario: Name with markup
- **WHEN** a schema's name contains `</script>`
- **THEN** the stamped page still parses and the name reads back unchanged

#### Scenario: Undeclared app action
- **WHEN** a schema binds `fire` and the app does not declare `fire`
- **THEN** the build succeeds, keeps the binding and logs a warning naming the input and `fire`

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
