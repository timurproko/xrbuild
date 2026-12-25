## REMOVED Requirements

### Requirement: Workspace controller mapping schemas

**Reason**: The panel no longer writes the controller mapping store. Duplicate, Custom, save, reset, order, bindings, rename and delete are removed, so their scenarios no longer describe the panel.

**Migration**: Saved binding choices are Headset Run presets. A schema changed by hand is edited in `config/controllers/mappings.json`.

## ADDED Requirements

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
