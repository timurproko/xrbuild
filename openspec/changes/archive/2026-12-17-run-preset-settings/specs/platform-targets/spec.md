# Platform targets delta

## MODIFIED Requirements

### Requirement: Headset input settings

When Headset is the current Run platform, General SHALL offer Hands and Controllers in Input, both on by default. Published Headset pages SHALL carry the admitted values; a package opening a published address SHALL use that page's values. Host targets SHALL NOT stamp this declaration.

#### Scenario: Default headset build
- **WHEN** a Headset app has no explicit input selection
- **THEN** General shows Hands and Controllers selected and a publication using those defaults declares both on

#### Scenario: Controllers turned off
- **WHEN** Controllers is removed from Input in General
- **THEN** the working settings reflect Controllers off and the next applicable publication declares Controllers off

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no Headset input declaration

### Requirement: Headset hand ray setting

General SHALL show Hand ray on Headset only when Hands is selected. Hand ray SHALL default Off and SHALL NOT point at runtime without Hands enabled. Applicable Headset publication SHALL carry the admitted value. Host targets SHALL NOT stamp it.

#### Scenario: Default headset build
- **WHEN** no Hand ray is explicitly selected and Hands is on
- **THEN** General shows Hand ray Off and an applicable publication declares it off

#### Scenario: Hand ray turned on
- **WHEN** a person turns Hand ray on in General
- **THEN** working settings store the choice and the next applicable publication declares it on

#### Scenario: Hands off
- **WHEN** the person turns Hands off after enabling Hand ray
- **THEN** the Hand ray row disappears and the applicable runtime does not point with hands

#### Scenario: Invalid value
- **WHEN** the app's `headset.handRay` or an admitted Hand ray setting is not a boolean
- **THEN** the affected validation rejects it instead of delivering an invalid value

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no Hand ray declaration

### Requirement: Run and Build share the selected platform slot

The panel SHALL retain the existing selection slot behavior between Run and Build, including Desktop, Headset and the Browser/Station slot. Lower Settings SHALL read the active Run platform, not the package target or a Build-only fallback. Preset operations SHALL NOT select a slot.

#### Scenario: Switch surface after choosing a platform
- **WHEN** the person selects Headset on Run or Station on Build, then switches surface
- **THEN** the workflow card shows its corresponding target while lower Settings uses the current Run platform from its first frame and after reload

#### Scenario: A surface does not offer the slot's platform
- **WHEN** the selected slot is not offered on a surface
- **THEN** that card's fallback does not change the stored slot or the Run preset list

#### Scenario: Saving the platform fails
- **WHEN** a platform save is refused
- **THEN** cards and Settings return to the accepted platform and do not leave a menu bound to the refused choice

#### Scenario: Browser settings with a Station target
- **WHEN** the active Run slot is Browser and the paired Build target is Station, including after reload
- **THEN** Build and Export admit Browser intent and validate their delivery projection independently, and lower Settings still shows Browser's values and presets

#### Scenario: Headset slot on Publish
- **WHEN** Headset is the saved active Run platform and the person switches to Publish or publishes from a second client
- **THEN** lower Settings shows Headset's values and the admitted settings are Headset's, without a temporary Browser choice replacing them

### Requirement: Shared platform Run declaration

The panel SHALL use the checked declaration for current-platform General controls, defaults, binding semantics, applicability and option labels. Portable preset storage and matching SHALL use checked portable intent rather than arbitrary manifest paths, summary values or session overrides.

#### Scenario: Desktop and Browser use the public shape
- **WHEN** either built-in Run declaration is read
- **THEN** its admitted fields, option order, defaults and locks are evaluated by the same mechanism as a declaring plugin

#### Scenario: Server presets follow the declaration
- **WHEN** a portable value is projected by an operation
- **THEN** the projection uses its checked owner and does not apply arbitrary manifest bindings or unknown schemas

#### Scenario: Page fields and feature sections share declared behavior
- **WHEN** General or feature settings are rendered
- **THEN** labels, applicability, defaults and locks use the current checked declaration and there is no duplicate dialog or summary

#### Scenario: Optimistic platform saves
- **WHEN** platform saves, surface changes, run pins or slot drops overlap with acknowledgements or refreshes
- **THEN** only the latest owned intent is settled or rolled back and another project's selection is never changed

#### Scenario: Preset menu lifecycle follows the declaration
- **WHEN** a preset is applied, explicitly saved, managed or reset
- **THEN** only the current platform's checked portable working values or explicitly chosen library record are edited; other lists and delivery choices stay independent

#### Scenario: Page values and preset application use the checked owner
- **WHEN** a preset is applied or applicable defaults are restored
- **THEN** the checked current platform supplies the admitted values and diagnostics, without changing Dev server or hiding a retained unavailable selection

#### Scenario: Preference identity and fallback remain compatible
- **WHEN** an explicit false or absent portable setting is read alongside a nonportable preference
- **THEN** explicit false is retained, absent values are resolved without a read-time write, and Dev server stays outside the preset

#### Scenario: Page summary consumes declared observations
- **WHEN** the person needs to see the current Run settings
- **THEN** only the actual applicable fields and the menu's selection state are shown, never summary chips

#### Scenario: Summary and field availability remain consumer-specific
- **WHEN** a selected value is unavailable or Fullscreen is forced
- **THEN** the field shows the applicable availability or forced-state information without changing portable preset matching

#### Scenario: Auto cursor preview does not depend on preset record shape
- **WHEN** the mouse cursor is Auto
- **THEN** preview style is based on the resolved display and projection, not on checking for legacy preset keys

#### Scenario: Wrong-owner refusal precedes preference effects
- **WHEN** a preset for another platform or an unadmitted owner is offered for application
- **THEN** it cannot write working values, application manifests or local preferences

### Requirement: Headless deterministic Run behavior

Checked declarations and explicit observations SHALL produce deterministic fields, choices, applicability and projection without hidden IO. Portable matching SHALL use checked saved values without consuming live observations or the old summary model.

#### Scenario: Plain Node model conformance
- **WHEN** a caller supplies checked input, portable values and explicit capability facts
- **THEN** it receives deterministic data without DOM shims, sleeps, hardware, network or filesystem setup

#### Scenario: A plugin preset round trip
- **WHEN** admitted portable plugin values on a supported Run platform are saved, loaded and applied
- **THEN** they retain their checked owner/version identity and match after restore without relying on legacy record fields

### Requirement: Run presets and parameter layout stay consistent

General SHALL show applicable declared runtime fields on Run, Publish and Build. The Run card SHALL contain only Platform and Dev server settings. General SHALL use standard half-row dropdowns and a following left-packed switch line. Applicable Fullscreen and Perspective controls SHALL retain forced-state explanations.

#### Scenario: Conditional headset fields
- **WHEN** Headset Input changes among None, Hands, Controllers and both
- **THEN** Input keeps the same half-row width, Controller models appears only for Controllers with Off first, and Hand ray appears only for Hands
- **AND** hidden rows have no placeholder and a completed save does not leave Input busy

#### Scenario: Development option and preset comparison
- **WHEN** the person changes only Dev server
- **THEN** it stays on the Run card and absent from the preset payload and match calculation

#### Scenario: Desktop and Browser general fields
- **WHEN** Desktop or Browser is selected
- **THEN** General shows the applicable Display or monitor, Input, Fullscreen and Perspective fields; an inapplicable field is absent rather than shown as not applicable
- **AND** Perspective On represents non-flat projection, without changing the saved value merely by drawing the switch

### Requirement: Surface tools reflect existing runtime support

Headset Run SHALL remain unsupported and refused before preparation or job admission. The lower Settings card SHALL appear on Run, Publish and Build and show only tools applicable to the current Run platform. Delivery-only fields SHALL remain in their workflow cards.

#### Scenario: Select a workflow surface
- **WHEN** the person opens Headset Run, Headset Build, native Debug-capable Settings or Publish
- **THEN** the panel respectively explains that direct Headset Run is unavailable, keeps launcher-only settings on Build, exposes supported Debug tools, or shows lower Settings alongside publication fields
- **AND** Browser/Desktop launch and target-specific Embedded behavior are not changed by moving the controls

### Requirement: Feature-owned tabs follow effective selections

Settings SHALL hide feature sections and rows that are inapplicable to the current Run platform and its inputs. App SHALL remain visible. If an active feature tab disappears, the panel SHALL select a visible fallback. A failed edit SHALL restore the accepted field values and their feature visibility.

#### Scenario: Edit headset Input while a mapping tab is active
- **WHEN** Controllers is unticked and App is active
- **THEN** both mappings disappear from App, App stays selected and General still shows Input
- **AND** enabling Controllers restores the mapping groups inside App, not as separate tabs

#### Scenario: Change the Headset Build preset
- **WHEN** the person applies a current-platform preset with different Controller intent while on Build
- **THEN** the applicable mapping groups in App follow that intent
- **AND** a refused change restores the prior input and groups without changing the Build target

#### Scenario: Other platforms use the same feature rule
- **WHEN** Mouse or Hands is not applicable to the effective input or platform
- **THEN** its settings tab is absent with no not-applicable state, and a formerly selected hidden tab is not restored on reload without being selected again

### Requirement: Platform parameters extend Run by declaration alone

Checked Run declarations SHALL drive generic General rendering, not grant persistence. Portable edits and presets SHALL remain within Browser, Desktop and Headset; contributed fields require a separate exact owner/version opt-in and checked projection. The panel SHALL NOT infer a portable schema or revive legacy manifest writes from a declaration alone.

#### Scenario: New conditional controls
- **WHEN** the panel serves a public Run declaration containing a switch and a dropdown whose visibility depends on it
- **THEN** General uses its checked labels, choices, defaults and visibility without a platform-specific renderer
- **AND** if the platform or contribution lacks checked portable edit authority, the rendered controls do not write portable records or legacy manifest fields

#### Scenario: Shared Save preset dialog stays unchanged
- **WHEN** the person saves declared Run values as a new preset
- **THEN** the dialog keeps its title, Save to and Name fields, and disabled Save until a nonblank name is entered
- **AND** parameter controls remain in Settings, not inside Save preset

#### Scenario: Real preset persistence and restore
- **WHEN** the person edits and saves a separately opted-in, exact-version contribution on a supported Run platform, reloads, edits either parameter and applies the saved preset
- **THEN** the preset survives workspace storage and reload, a nonmatching edit shows Custom, and Apply restores both values in the checked owner's namespace
- **AND** only an approved projection can consume the restored values; the standalone declaration was not sufficient to authorize the edit or projection
- **AND** reset uses applicable defaults without changing another platform's settings

#### Scenario: Missing display cache entry has no inherited label
- **WHEN** a saved display has a prototype-property name, no installed provider and no own cached name
- **THEN** dropdown text uses the saved raw ID with the availability suffix, not an inherited property
- **AND** an own known label is used when available

## REMOVED Requirements

### Requirement: Run settings agree across fields, modal, presets and tags
**Reason**: General is the only Run field editor; there is no duplicate dialog or summary. Matching uses saved portable intent rather than effective display values.
**Migration**: Use the lower Settings fields and header menu; do not recreate the old record format.

### Requirement: Boolean tags represent enabled visible values only
**Reason**: Run summary tags are removed.
**Migration**: Read the actual switch or dropdown in General.

### Requirement: Run summary chips name only selected values
**Reason**: The Run preset row and summary chips are removed.
**Migration**: Read the actual selections in lower Settings; existing admitted declaration validation is not changed solely to remove chips.
