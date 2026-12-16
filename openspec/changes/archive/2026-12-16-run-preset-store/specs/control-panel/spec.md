# Control panel spec delta

## ADDED Requirements

### Requirement: Independent portable Run preset storage

The new model SHALL keep one ordered workspace preset list per Run platform (Browser, Desktop and Headset) and a separate working copy per app, scoped by Run platform. Reads SHALL NOT create either store. Named preset values SHALL change only on explicit save. The new stores SHALL NOT read, import, backfill, or retire the previous Run preset records or choices.

#### Scenario: New model with old records present
- **WHEN** the new model reads a workspace where only the previous Run presets and app choices exist
- **THEN** all three lists are empty, the app has no new working values, and the previous records and choices are untouched

#### Scenario: Platform and app isolation
- **WHEN** a caller saves or reorders Browser presets or edits one app's Browser working copy
- **THEN** the Desktop and Headset lists, other working copies, app manifests and delivery settings remain untouched
- **AND** editing the working copy does not overwrite a named preset, and deleting a library record does not clear working values

#### Scenario: Working copies follow catalog identity through project moves
- **WHEN** an app with saved working values moves to another section, moves back, or is archived and restored
- **THEN** each platform still has its latest working values and revision, with no reset or second app working copy
- **AND** different project roots and bundled versus workspace identities remain isolated

#### Scenario: Duplicate project folders and catalog key reassignment
- **WHEN** apps in one origin have the same folder name, even if discovery suffixes only one catalog key
- **THEN** the store refuses all members of that ambiguous group
- **AND** a discovered candidate excluded from the catalog because its manifest path is unsafe still counts toward ambiguity but cannot open a working copy itself
- **AND** if a different app later acquires the old key, it cannot read or overwrite the prior owner's working copy

#### Scenario: Existing workflows before cutover
- **WHEN** a caller uses the existing panel UI, Run, Publish, Build or Export before the new model is adopted
- **THEN** it neither reads nor writes the new stores and retains its current behavior

#### Scenario: Applying a saved preset is revision-bound
- **WHEN** a caller identifies a saved preset by ID and platform with current source-library and destination working-copy revisions
- **THEN** the store copies that preset's values to only the specified app and platform, without modifying the library
- **AND** stale source or destination revisions, a missing or wrong-platform record, or corrupt source data leave the working copy unchanged

### Requirement: Run preset payloads carry portable intent only

Both new stores SHALL contain only applicable General, Mouse and Render intent, one Hands library preset reference, a set of Debug library layout references, and portable plugin contributions subject to separate admission. Platform SHALL scope the record outside its payload. The codec SHALL preserve explicit values separately from defaults and local effective values.

#### Scenario: Store selections without copying their libraries or resolving the machine
- **WHEN** portable intent contains a display or monitor choice, a Hands preset selection or Debug layouts
- **THEN** it retains only portable selection identities, never a raw monitor index, device serial, Hands parameters, Debug layout definitions or Debug topic bindings
- **AND** checking the stored shape neither dereferences the libraries nor substitutes available hardware

#### Scenario: Round trip explicit intent
- **WHEN** the values include an explicit false, an empty input or Debug selection, or an explicit Render value equal to an app default
- **THEN** those values survive the round trip, and the explicit Render value remains distinct from App default or Inherit

#### Scenario: Headset input toggles retain saved choices
- **WHEN** a Headset preset or working copy has a Hand ray or Controller models selection and Hands, Controllers or both are turned off and on again
- **THEN** the input edits succeed and neither saved preference is rejected, erased or replaced
- **AND** the preferences remain saved intent even when the corresponding control or runtime effect does not apply

#### Scenario: Nonportable or inapplicable values
- **WHEN** a proposed payload includes platform, Dev server, App settings, UI Kit, app controller actions or bindings, package identity or version, Embed, Publish settings, panel appearance, recording, calibration, machine bindings, secrets, paths or values outside the platform's portable schema
- **THEN** admission refuses the payload rather than copying or silently stripping those fields

### Requirement: Typed portable plugin admission

Portable plugin contributions SHALL use bounded, passive typed values under an owner-qualified semantic schema version. Caller-supplied new or changed contributions SHALL require their exact checked installed schema. A revision-bound copy MAY preserve structurally safe opaque values from its saved source. Storage shape checking SHALL be independent of local bindings and installed capabilities and SHALL NOT grant runtime or delivery admission.

#### Scenario: Owner or schema disappears
- **WHEN** the exact installed owner or version cannot be resolved for a structurally safe contribution in either new store
- **THEN** the values remain identifiable and unchanged on reads and unrelated saves but are not admitted for execution or shipping
- **AND** a different owner or version cannot claim the block, and returning the exact schema requires revalidation before admission

#### Scenario: Installed exact schema no longer admits saved values
- **WHEN** a structurally safe saved block fails checking against the installed exact schema
- **THEN** it remains readable and survives unrelated writes, but it does not appear in the admitted output

#### Scenario: Copy a saved preset after its plugin owner becomes unavailable
- **WHEN** a revision-bound copy reads a saved preset with a structurally safe unavailable contribution
- **THEN** the app's working copy retains that block unchanged, even if the destination had no entry
- **AND** copying does not admit it for runtime or delivery

#### Scenario: Unsafe or unauthorized contribution
- **WHEN** an ordinary write supplies a new or changed undeclared, malformed, oversized or nonportable contribution, or its values fail the exact owner's type constraints
- **THEN** the write is refused without replacing stored state, even if the caller's unadmitted values match a saved preset

### Requirement: Revision-safe portable preset writes

Each new store SHALL publish validated changes atomically and require its current revision. Corrupt, oversized or unsafe input SHALL be reported without treating it as missing or rewriting it. A refused write SHALL leave the previous committed state intact.

#### Scenario: Concurrent edits
- **WHEN** two callers attempt to change the same committed revision
- **THEN** at most one update commits and the competing or stale writer must reload instead of overwriting it

#### Scenario: Save fails before replacement
- **WHEN** an attempted update fails before atomic replacement
- **THEN** readers still see the previous complete state, never a partial document
- **AND** a caught failure releases the operation's own lock and temporary files

#### Scenario: Atomic replace between the path check and open
- **WHEN** a valid atomic replacement changes the file identity between a reader's path check and open
- **THEN** the reader retries once from a fresh guarded path check and accepts only a complete, matching, safe snapshot with its corresponding revision
- **AND** it refuses a persistent mismatch or an unsafe path instead of returning empty or unchecked state

#### Scenario: A brief Windows file-sharing conflict delays replacement
- **WHEN** a reader temporarily blocks the atomic rename on Windows
- **THEN** the writer holds its locks during a bounded retry and checks paths, ownership and expected revisions before each attempt
- **AND** a stale revision, unsafe path or exhausted retry refuses the save without overwriting the committed document

#### Scenario: An abandoned lock can be removed offline
- **WHEN** a writer dies with its lock still present
- **THEN** reads still return the last committed snapshot and writes refuse with offline recovery guidance rather than stealing the lock
- **AND** after all workspace writers are confirmed stopped, an operator can remove the exact abandoned lock and retry without altering the committed document

#### Scenario: A file obstructs a store parent
- **WHEN** a file or other unsafe entry blocks a required storage directory, even if the leaf reports that it is missing
- **THEN** both new stores refuse access rather than report empty state and leave the obstruction untouched

#### Scenario: Corrupt new file
- **WHEN** the library or app working copy is unreadable, malformed, unsupported, oversized or unsafe
- **THEN** the store reports the problem and refuses replacement without exposing stored contents in the error
