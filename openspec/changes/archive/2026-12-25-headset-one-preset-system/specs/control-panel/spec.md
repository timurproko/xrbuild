## ADDED Requirements

### Requirement: Headset controller sections use the block's Run presets menu

When Headset Controllers apply, the first Settings block SHALL contain their mappings and no controller schema selector. Their bindings SHALL be Headset Run values, chosen with the block's one Run presets menu, with the established run lock. Binding edits and Run presets SHALL NOT change a controller schema or an app's own mapping.

#### Scenario: Headset app
- **WHEN** an app selects Headset and Controllers
- **THEN** the controller subgroup shows, and it disappears when Controllers or the platform no longer applies

#### Scenario: One preset menu for the block
- **WHEN** the person opens the Controllers tab of a Headset app
- **THEN** the Settings header shows only the Headset Run presets menu, and the controller subgroup has no preset menu

#### Scenario: Other preset menus unchanged
- **WHEN** standalone Hands presets are opened
- **THEN** their Custom, Save preset and Reset to defaults behavior remains independent of controller bindings

## MODIFIED Requirements

### Requirement: Drawn controllers with action callouts

The Controllers section SHALL show the panel's own line drawing of the left and right controllers, a front view and a small side view for trigger and grip, with one colour-coded callout per input slot. Each callout's menu SHALL list only actions of that slot's kind, including the app's declared actions. The right system button SHALL show as reserved and not editable. Edits SHALL save to the app's Headset Run settings at once.

#### Scenario: Menus filtered by kind
- **WHEN** the app declares `fire` as a button action and `zoom` as an axis action
- **THEN** the A button's menu lists Fire and not Zoom, and the thumbstick up / down menu lists Zoom and not Fire

#### Scenario: Edit saves
- **WHEN** the person sets the right A button to Fire and reloads the page
- **THEN** the callout shows Fire and the app's Headset Run settings bind `button-a` on the right hand to `fire`

#### Scenario: System button
- **WHEN** the section shows the right controller
- **THEN** its system button callout reads "Reserved by the system" and offers no menu

#### Scenario: Undeclared action
- **WHEN** the Headset Run settings bind an action this app does not declare
- **THEN** that callout shows the id with a warning mark

#### Scenario: Narrow card
- **WHEN** the card is narrower than the two halves side by side
- **THEN** the left and right controllers stack, and every callout stays reachable with its colour dot

### Requirement: Run preset payloads carry portable intent only

Both new stores SHALL contain only applicable General, Mouse and Render intent, Headset controller bindings, one Hands library preset reference, a set of Debug library layout references, and portable plugin contributions subject to separate admission. Platform SHALL scope the record outside its payload. The codec SHALL preserve explicit values separately from defaults and local effective values.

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

#### Scenario: Headset controller bindings
- **WHEN** a Headset payload carries both hands' controller bindings in a schema's shape
- **THEN** they are stored whole, while app controller action declarations and Browser or Desktop bindings are refused

#### Scenario: Nonportable or inapplicable values
- **WHEN** a proposed payload includes platform, Dev server, App settings, UI Kit, app controller actions, controller bindings outside Headset, package identity or version, Embed, Publish settings, panel appearance, recording, calibration, machine bindings, secrets, paths or values outside the platform's portable schema
- **THEN** admission refuses the payload rather than copying or silently stripping those fields

## REMOVED Requirements

### Requirement: Controllers settings section for headset apps
**Reason**: Controller bindings are Headset Run values chosen with the block's one Run presets menu; the controller schema selector and its Duplicate, Rename, Delete and reorder are gone from the panel.
**Migration**: Saved schemas are copied once into Headset Run presets, where the Run presets menu renames, duplicates, deletes and reorders them. See "Headset controller sections use the block's Run presets menu".
