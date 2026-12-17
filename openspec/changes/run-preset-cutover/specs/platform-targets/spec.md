# Platform targets delta

## ADDED Requirements

### Requirement: Operations admit the current Run platform's intent

Run, Publish, Build and Export SHALL resolve the same current Run platform's normalized portable working values, represented by a matching preset or by Custom. A destination SHALL consume only applicable, checked values. A preset SHALL NOT select the operation's platform, target, publisher, deployment, package identity, version, Embed or signing. Build SHALL package the applicable values shown for the app, not recover another platform's preset.

#### Scenario: Matching and Custom across surfaces
- **WHEN** the current platform's values match a named preset or are changed so none matches, then Run, Publish, Build or Export is requested
- **THEN** each admits that platform's matching preset or checked Custom intent respectively, with the same intent wherever the capability applies
- **AND** moving between surfaces does not recover another platform's selected preset or retarget delivery

#### Scenario: Build-only options
- **WHEN** a preset is applied or runtime settings change before a hosted Build
- **THEN** the selected Build target, title, version, Embed, signing and publication identity remain separate, and the staged host config contains the applicable admitted runtime settings

#### Scenario: Incompatible target boundary
- **WHEN** a target has no admitted projection for a field or the field belongs to another platform owner
- **THEN** the operation does not copy or execute the field, borrow a second preset or change targets
- **AND** if the operation requires that projection it refuses with guidance rather than claiming the field was applied

#### Scenario: App-owned and local values
- **WHEN** a preset is saved, applied, launched or delivered
- **THEN** settings and bindings owned by the app remain app-owned and do not enter the portable preset; machine bindings resolve only in their local or explicitly supported delivery context
- **AND** secrets, author paths, live overrides, deployment data and unknown executable plugin values never enter the portable preset or leak into output

### Requirement: Admitted operations keep one settings snapshot

Each admitted operation SHALL use one immutable snapshot of the accepted working-copy and library revisions and applicable resolved references. Later capability checks SHALL be against that snapshot's values and owners. They SHALL fail on a lost required capability, not substitute a newer revision or another value. Delivery preflight, preparation and final staging SHALL share the admitted settings.

#### Scenario: Stale before admission
- **WHEN** the presented settings revision no longer describes the selected app and platform at admission
- **THEN** the panel refuses that stale request and asks to reload the settings, without launching or enqueuing a job

#### Scenario: Referenced library changes before admission
- **WHEN** applicable Hands preset contents or ordering, the selected base profile, Debug layout contents/membership or the applied shortcut changes after settings are shown but before the action is admitted
- **THEN** the action refuses with reload guidance even if the portable preset and working-copy documents are unchanged

#### Scenario: Settings change after admission
- **WHEN** an accepted operation waits for a build, tool preparation or another job and a named preset, Custom value, Hands profile, Debug layout or applicable shortcut is edited or deleted
- **THEN** that operation still uses its accepted settings and resolved reference values, and a later operation uses the later state

#### Scenario: Capability removed while queued
- **WHEN** a selected display, monitor, input, required plugin owner or schema in a queued snapshot is no longer available when it would be used
- **THEN** the job fails with the selected value's specific reason before launch or delivery side effects, without switching revision, provider or owner

#### Scenario: Capability refresh with unchanged owner
- **WHEN** a required preparation refreshes host or service artifacts but the admitted selection remains valid with that owner and schema
- **THEN** the operation can use the refreshed artifacts with its original settings, keeping the existing readiness and delivery checks

### Requirement: Unavailable Run choices remain selected

An explicit unavailable display, monitor, input, tracker or other applicable selection SHALL stay saved and selected, with `<name> (not available)` shown where it is chosen. It SHALL NOT change preset matching or silently run with a substitute. Run SHALL refuse with a specific reason until the selection is available or deliberately changed, without a fallback confirmation path.

#### Scenario: Provider is disabled or absent
- **WHEN** a Desktop preset still selects an unavailable display or the selected Hand tracker is missing or disabled
- **THEN** Run is blocked with the display or tracker reason; it does not select Desktop or another tracker, even on a direct request

#### Scenario: Monitor disappeared
- **WHEN** the selected local monitor is no longer present
- **THEN** the dropdown retains the unavailable choice and Run does not use a different monitor or coerce the choice to index zero

#### Scenario: Browser unsupported Hand provider
- **WHEN** Browser still selects Hand but the selected provider does not support Browser
- **THEN** Hand stays selected and Run explains the mismatch rather than launching a reduced input set

#### Scenario: Replacement or restored capability
- **WHEN** the person chooses a different valid value, or the original capability returns unchanged
- **THEN** matching uses the normalized saved intent; replacing the value does not overwrite the old preset, and a restored capability does not require saving the same preset again

### Requirement: Explicit monitor slots require verified placement

Choosing a non-default screen in the existing Desktop or Browser picker SHALL bind an opaque slot to a checked local target and save only the slot in working intent. At placement each managed launcher SHALL verify the admitted target against current display topology and refuse missing, different or ambiguous targets without falling back to primary. Neither the local binding nor its slot SHALL ship in delivery output.

#### Scenario: First selection on a fresh machine
- **WHEN** a person chooses a verifiable second screen in a fresh workspace
- **THEN** the picker creates or reuses its local slot binding and acknowledges the working value only after it can resolve that slot; both managed launchers place the app on that screen

#### Scenario: Same index now points elsewhere
- **WHEN** an explicit bound screen is disconnected or replaced after Run admission and before window placement, even if another screen has the same index
- **THEN** both launchers fail that attempt with the selected monitor's unavailable reason, do not load the app on a different screen, and preserve the saved choice

#### Scenario: Same target changes index
- **WHEN** the admitted target remains verifiably the same but its enumeration index changes
- **THEN** placement follows that verified target, not its old index

#### Scenario: Host started but placement not confirmed
- **WHEN** a managed native host has spawned for an explicit slot but has not reported its verified window placement
- **THEN** Run remains starting until its own confirmation or bounded failure; a late refusal is reported as a launch failure with the selected monitor's reason, not a successful Run

#### Scenario: Stop before native placement confirmation
- **WHEN** Stop cancels a starting native host before placement is acknowledged
- **THEN** the attempt shuts down without becoming running, and a late acknowledgement cannot revive it or affect a replacement run

#### Scenario: Local values do not ship
- **WHEN** Build, Publish or Export uses a preset containing an explicit monitor slot
- **THEN** the slot, its device binding and its current index are absent from staged and final delivery; the destination may use its independent checked display policy

## MODIFIED Requirements

### Requirement: Run and Build share the selected platform slot

The server SHALL keep one app-scoped revisioned active Run platform independent of surface presentation and the Build target. Existing Run/Build pairing SHALL map Desktop to Desktop, Headset to Headset and Browser to Station. Only an explicit platform selection SHALL update the slot; surface changes, applying presets and delivery SHALL NOT rewrite it.

#### Scenario: Switch surface after choosing a platform
- **WHEN** the person selects Headset on Run, or Station on Build, and switches surface
- **THEN** the paired surface immediately uses Headset or Browser respectively, with its applicable fields, tabs, chips and presets
- **AND** reload and a second client see the same server-owned slot

#### Scenario: A surface does not offer the slot's platform
- **WHEN** another surface cannot show the saved platform's controls
- **THEN** its presentation does not replace the authoritative slot; returning restores the same slot and settings

#### Scenario: Saving the platform fails
- **WHEN** two clients try to change a slot from the same revision or a platform save is refused
- **THEN** at most one save commits, and failed views roll back to the latest acknowledged slot without starting a stale operation

#### Scenario: Browser settings with a Station target
- **WHEN** the active Run slot is Browser and the paired Build target is Station, including after reload
- **THEN** Build and Export admit Browser intent and validate their delivery projection independently, rather than choosing Desktop from the target

#### Scenario: Headset slot on Publish
- **WHEN** Headset is the saved active Run platform and an action switches to Publish or publishes from a second client
- **THEN** the admitted settings are Headset's and appear on the staged and served page without a temporary Browser choice replacing them

### Requirement: Headset input settings

The Headset platform's working values SHALL hold Hands and Controllers selections, both on by default, using the existing Headset controls. Headset staged pages and publications SHALL stamp the admitted selections. Host targets SHALL NOT stamp them. The installed launcher SHALL use the published page, not its staged copy.

#### Scenario: Default headset build
- **WHEN** a Headset app without an explicit input override is built
- **THEN** its input control shows both selected and its staged page declares both inputs on

#### Scenario: Controllers turned off
- **WHEN** the person unchecks Controllers for an app on the Headset platform
- **THEN** the working values save that choice, the next Headset staged page declares controllers off, and a new Publish is required to change the live page

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no headset input declaration

### Requirement: Headset hand ray setting

Headset Hand ray SHALL be off by default, use the existing Headset control and apply only while Hands is selected. Headset stage and Publish SHALL stamp the applicable admitted values, but changing an installed launcher's page requires Publish. Host targets SHALL NOT stamp them.

#### Scenario: Default headset build
- **WHEN** a Headset app with no Hand ray override is built
- **THEN** Hand ray reads unchecked and its staged page declares it off

#### Scenario: Hand ray turned on
- **WHEN** the person checks Hand ray with Hands selected
- **THEN** the app's Headset working values store `handRay: true` and the next Headset stage declares it on

#### Scenario: Hands off
- **WHEN** Hand ray was on and the person turns Hands off
- **THEN** Hand ray is unavailable and the projected headset runtime does not point with hands
- **AND** input toggles preserve saved Hand ray and Controller models choices and restore their effect only when Hands or Controllers respectively are re-enabled

#### Scenario: Invalid value
- **WHEN** a Headset Hand ray input is not a boolean
- **THEN** it is rejected by the relevant manifest or working-copy validator and is not built

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no hand ray declaration

### Requirement: Run settings agree across fields, modal, presets and tags

A platform's existing Run fields, modal and tags SHALL use the shared saved/effective model. Preset save and comparison SHALL use normalized portable intent rather than forcing those values to equal runtime observations. Development-only fields SHALL stay out of presets and matching.

#### Scenario: Compare fields, modal, presets and tags
- **WHEN** a supported platform's fields are edited and the modal is opened
- **THEN** the fields and modal reflect the same settings, tags reflect offered effective selections and the preset stores only applicable portable intent
- **AND** switching platforms does not leak another platform's raw values

### Requirement: Shared platform Run declaration

Platforms SHALL use an ordered owner-checked Run declaration for controls, defaults, conditions, options, capabilities, summaries and checked projections. Portable storage and comparison SHALL use the portable payload schema. Safe plugin additions SHALL require the owning portable opt-in and an admitted consumer projection, not permission to copy arbitrary plugin fields.

#### Scenario: Desktop and Browser use the public shape
- **WHEN** either built-in Run declaration is read from the registry
- **THEN** it passes the same declaration validation as a declaring plugin and retains applicable fields, options, locks and defaults

#### Scenario: Server presets follow the declaration
- **WHEN** a preset is validated or used by Build or Export
- **THEN** the portable schema checks storage and the applicable owner-checked declaration controls projection, without copying unchecked plugin data

#### Scenario: Page fields and feature sections share declared behavior
- **WHEN** Run fields, Run dialog fields or feature sections render
- **THEN** the checked declaration determines their applicable controls and capability facts do not rewrite the saved values

#### Scenario: Optimistic platform saves
- **WHEN** platform presses, surface switches, Run pins or slot-order changes overlap with acknowledgements, failures or refreshes
- **THEN** the page follows its latest owned optimistic state and rolls back only that failed intent
- **AND** an older completion cannot settle a newer request or another project

#### Scenario: Preset menu lifecycle follows the declaration
- **WHEN** the person selects, saves, overwrites, duplicates, renames, deletes, reorders or resets through the existing controls
- **THEN** its current platform determines the list and defaults, independent revisioned documents control persistence and deletion keeps working values
- **AND** other platforms retain their order and the menu displays a matching preset or Custom from the working values

#### Scenario: Page values and preset application use the checked owner
- **WHEN** Run, its dialog, Build or Export reads current settings, applies a preset or resets working values
- **THEN** the current app/platform and checked declaration determine the applicable projection; another owner's data cannot apply unchecked fields and Dev server stays outside the preset

#### Scenario: Preference identity and fallback remain compatible
- **WHEN** the page reads a surviving nonpreset preference, such as Dev server
- **THEN** its own compatibility rule remains independent of portable preset state
- **AND** no legacy selected-preset key is consulted and explicit false in portable intent is not replaced by a default

#### Scenario: Page summary consumes declared observations
- **WHEN** Desktop, Browser or Headset values are summarized
- **THEN** the declaration determines chip text, order, labels and visibility; hidden or empty choices and Dev server emit no chip

#### Scenario: Summary and field availability remain consumer-specific
- **WHEN** a saved display or Hand capability is unavailable or still loading
- **THEN** the field keeps the selected intent and shows the unavailable label when confirmed; summary observations do not change matching or supply a launch fallback

#### Scenario: Auto cursor preview does not depend on preset record shape
- **WHEN** a declared host platform uses owner-qualified settings and the cursor style is Auto
- **THEN** the preview follows the checked backend display and 2D state, showing the system pointer except for a 3D external display's arrow

#### Scenario: Wrong-owner refusal precedes preference effects
- **WHEN** a preset for another platform is applied
- **THEN** application refuses before writing preferences, manifests or working values and does not trigger a successful apply or reload

### Requirement: Platform parameters extend Run by declaration alone

Adding an admitted declaration switch or dropdown SHALL extend applicable Run fields, modal and chips with its declared conditions, labels and order. To participate in the new portable library and working-copy matching, a plugin value SHALL also have a checked portable opt-in and approved projection. A declaration alone SHALL NOT make arbitrary plugin settings portable.

#### Scenario: New conditional controls
- **WHEN** a discovered public packager declares a new switch and a dropdown whose visibility depends on that switch
- **THEN** Run and its adjustment dialog use the declared labels, options, defaults, order and visibility
- **AND** a visible true switch emits its label, a false switch without a declared off label or a hidden switch emits nothing, and a visible dropdown emits its selected value label

#### Scenario: Shared Save preset dialog stays unchanged
- **WHEN** the person saves the applicable checked Run values as a new preset
- **THEN** the existing Save preset dialog keeps its title, Save to and Name fields, and disabled Save until a nonblank name is entered
- **AND** parameter fields stay on Run and in the adjustment dialog, not inside Save preset

#### Scenario: Real preset persistence and restore
- **WHEN** two declared parameters with non-default values are saved and the panel is reloaded
- **THEN** the app keeps the checked values in its exact owner's namespace and Build uses them
- **AND** a platform a plugin declares has no Run presets, so no portable preset stores or applies them, and Reset uses declared defaults without affecting another platform's settings

#### Scenario: Missing display cache entry has no inherited label
- **WHEN** a saved display has a prototype-property name, no installed provider and no own cached name
- **THEN** the display label uses a safe saved identifier, never an inherited property
- **AND** an own cached provider name can supply its visible label

### Requirement: Headset publication uses the selected Run choice

Publishing or updating with Headset as the current Run platform SHALL stamp the admitted preset or checked Custom values and the app's resolved LEFT/RIGHT controller mappings into the actual published page. Publish SHALL NOT read a different Build-slot preset. Realistic models SHALL include their required same-origin assets.

#### Scenario: Custom values survive the Publish platform switch
- **WHEN** the person chooses Hands, Controllers, Controller models and Hand ray on the current Headset platform and switches to Publish
- **THEN** the staged and served published page declares those exact normalized values and applies them without fetching panel settings
- **AND** Publish does not change the app's platform, route, deployment or stored values

#### Scenario: Selected saved Run preset
- **WHEN** the current Headset working settings match a saved preset and the app is published or updated
- **THEN** publication stamps its admitted applicable intent, as matched by the Run controls under that owner's declaration
- **AND** a Build slot's Headset preset is not used if another Run platform is current

#### Scenario: Missing or unavailable preset
- **WHEN** an action presents a stale or unavailable Headset selection or an unavailable declaration
- **THEN** the action refuses with guidance without running unchecked fields, reading an old Run record or silently using a request-supplied Custom fallback

#### Scenario: Resolved controller bindings
- **WHEN** the app's mapping preset or Custom bindings are changed for either controller and the app is published
- **THEN** the published page contains both controllers' resolved bindings and the mapping identity and revision, including edits that retain the same mapping ID

#### Scenario: Realistic controller assets
- **WHEN** Controllers is enabled with Realistic models at publication
- **THEN** the published output includes the required model files, manifest, licence and notice at the runtime's same-origin paths
- **AND** Off or Simple ray does not add those model assets

### Requirement: Models reproduce main's per-platform behavior

The headless models SHALL preserve field order, option order, defaults, locks, tooltips, chips and tab visibility except where current-platform intent, unavailable selection or the new preset store supersedes legacy behavior. Saved intent, offered controls and operation-specific runtime projections SHALL remain distinct.

#### Scenario: Before and after per-platform cases
- **WHEN** unaffected Desktop, Browser and Headset baseline cases are replayed
- **THEN** fields, defaults, chips and feature tabs retain their behavior without adding Run fields or changing Headset packaging policy

#### Scenario: A disabled external display provider
- **WHEN** an external display is saved with Fullscreen off and its provider is disabled
- **THEN** the selected display shows as unavailable, the saved Fullscreen intent is retained and Run refuses rather than launching a different display
- **AND** forced or unavailable runtime values do not change preset matching

### Requirement: Existing Run state loads without migration writes

The panel SHALL use only the new library and working-copy records for app presets. Legacy Run records and superseded app-preset choices SHALL be retired without import, backfill or a compatibility reader. App manifests and unrelated settings SHALL NOT be migrated. Unavailable new records SHALL be preserved. Revision and admission checks SHALL remain effective.

#### Scenario: Existing Desktop, Browser and Headset records
- **WHEN** an existing workspace has old Run records, including Desktop3D, and old per-app selection keys
- **THEN** the new library shows only its own records, old choices are discarded rather than restored and unrelated project and workspace bytes remain unchanged

#### Scenario: No Run declaration
- **WHEN** a legacy host or web platform plugin declares no Run parameters or capabilities
- **THEN** its target-derived behavior remains without a plugin source change or an unchecked plugin preset projection

#### Scenario: Unavailable owner
- **WHEN** a new preset belongs to a plugin whose declaration is unavailable
- **THEN** it is retained and cannot apply unchecked settings, while available platform presets remain usable

#### Scenario: Concurrent write
- **WHEN** a preset mutation supplies a stale revision or collides with an owned lock
- **THEN** it is refused without replacing existing state
