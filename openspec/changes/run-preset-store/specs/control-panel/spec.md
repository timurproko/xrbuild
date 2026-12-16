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

#### Scenario: Existing workflows before cutover
- **WHEN** a caller uses the existing panel UI, Run, Publish, Build or Export before the new model is adopted
- **THEN** it neither reads nor writes the new stores and retains its current behavior

### Requirement: Run preset payloads carry portable intent only

Both new stores SHALL admit only applicable General, Mouse and Render intent, one Hands library preset reference, a set of Debug library layout references, and admitted portable plugin contributions. Platform SHALL scope the record outside its payload. The codec SHALL preserve explicit values separately from defaults and local effective values.

#### Scenario: Store selections without copying their libraries or resolving the machine
- **WHEN** portable intent contains a display or monitor choice, a Hands preset selection or Debug layouts
- **THEN** it retains only portable selection identities, never a raw monitor index, device serial, Hands parameters, Debug layout definitions or Debug topic bindings
- **AND** checking the stored shape neither dereferences the libraries nor substitutes available hardware

#### Scenario: Round trip explicit intent
- **WHEN** the values include an explicit false, an empty input or Debug selection, or an explicit Render value equal to an app default
- **THEN** those values survive the round trip, and the explicit Render value remains distinct from App default or Inherit

#### Scenario: Nonportable or inapplicable values
- **WHEN** a proposed payload includes platform, Dev server, App settings, UI Kit, app controller actions or bindings, package identity or version, Embed, Publish settings, panel appearance, recording, calibration, machine bindings, secrets, paths or values outside the platform's portable schema
- **THEN** admission refuses the payload rather than copying or silently stripping those fields

### Requirement: Typed portable plugin admission

Portable plugin contributions SHALL use bounded, passive typed values under an owner-qualified semantic schema version. New or changed contributions SHALL require their exact checked installed schema. Storage shape checking SHALL be independent of local bindings and installed capabilities and SHALL NOT grant runtime or delivery admission.

#### Scenario: Owner or schema disappears
- **WHEN** the exact installed owner or version cannot be resolved for a structurally safe contribution in either new store
- **THEN** the values remain identifiable and unchanged on reads and unrelated saves but are not admitted for execution or shipping
- **AND** a different owner or version cannot claim the block, and returning the exact schema requires revalidation before admission

#### Scenario: Installed exact schema no longer admits saved values
- **WHEN** a structurally safe saved block fails checking against the installed exact schema
- **THEN** it remains readable and survives unrelated writes, but it does not appear in the admitted output

#### Scenario: Unsafe or unauthorized contribution
- **WHEN** a write adds or changes an undeclared, malformed, oversized or nonportable contribution, or its values fail the exact owner's type constraints
- **THEN** the write is refused without replacing the stored state

### Requirement: Revision-safe portable preset writes

Each new store SHALL publish validated changes atomically and require its current revision. Corrupt, oversized or unsafe input SHALL be reported without treating it as missing or rewriting it. A refused write SHALL leave the previous committed state intact.

#### Scenario: Concurrent edits
- **WHEN** two callers attempt to change the same committed revision
- **THEN** at most one update commits and the competing or stale writer must reload instead of overwriting it

#### Scenario: Save fails before replacement
- **WHEN** an attempted update fails before atomic replacement
- **THEN** readers still see the previous complete state, never a partial document

#### Scenario: Corrupt new file
- **WHEN** the library or app working copy is unreadable, malformed, unsupported, oversized or unsafe
- **THEN** the store reports the problem and refuses replacement without exposing stored contents in the error
