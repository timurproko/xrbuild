# platform-targets Specification

## Purpose

Defines how platform packagers consume verified read-only built and optional source trees through the shared delivery pipeline, keeping package content independent of author and plugin source folders.

## Requirements

### Requirement: Platform packagers are pipeline targets

Every platform packager SHALL implement the target contract, receive only verified read-only staged trees and write only to its output folder.

#### Scenario: Station package
- **WHEN** the person builds a station package
- **THEN** its content comes only from the verified staged tree

### Requirement: Staged source tree for targets

A target SHALL be able to request the staged source tree as a second read-only input, built by the same stages as the source export.

#### Scenario: Headset app with embedded source
- **WHEN** the person builds a headset package for an app
- **THEN** the package embeds the same app source that a source export of that app contains

### Requirement: Embed option per platform

Every package platform except Headset SHALL offer an Embed setting, checked by default. When checked, the package SHALL contain the built app and run it locally. When unchecked, the package SHALL open the app's published address, and Build SHALL be refused before a job starts while the app has no published address. Headset SHALL instead use its fixed published immersive launch policy.

#### Scenario: Default package
- **WHEN** an app is packaged for a non-Headset platform without changing Embed
- **THEN** the package contains the built app and runs without network access

#### Scenario: Unembedded package of an unpublished app
- **WHEN** Embed is unchecked on a non-Headset platform and the app has no published address
- **THEN** Build is disabled and its tooltip says to publish the app first or check Embedded, with no error shown

### Requirement: Hosted hand targets expose reconstructable output

A hosted Hand target SHALL provide a reviewed format adapter that reconstructs its actual final installed namespace for closure reconciliation before publication. Expected paths and SHA-256 SHALL derive from verified inputs, not a target-supplied success receipt. Targets without supported reconstruction SHALL refuse with actionable migration guidance before producing a purportedly complete Hand package.

#### Scenario: Portable folder ZIP
- **WHEN** a Desktop Hand target creates its final ZIP
- **THEN** readback of that ZIP accounts for every expected installed path and file hash before versioned publication

#### Scenario: Hashed container names
- **WHEN** a target stores payloads under hashed container names or a format-native weaker digest
- **THEN** its adapter reconstructs the destination path map and independently checks the installed bytes with closure SHA-256

#### Scenario: Ambiguous container metadata
- **WHEN** a container has conflicting path records, duplicate destinations, unsafe paths or an unreadable member
- **THEN** the target fails with a bounded diagnostic and leaves earlier published output intact

#### Scenario: Legacy Hand target lacks an adapter
- **WHEN** a previous-contract hosted Hand target cannot reconstruct its final hand payload
- **THEN** Build refuses with target-update guidance instead of treating staged bytes or a warning as final package acceptance

#### Scenario: Existing unrelated target
- **WHEN** a non-Hand compatibility target or a web-only target uses its existing supported delivery path
- **THEN** this hosted Hand contract does not impose native payloads or remove its existing integrity checks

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

### Requirement: Automatic local headset signing identity

An explicit headset Build SHALL create a unique local-development identity for the selected package ID when absent, using only the already provisioned toolchain. Normal launches SHALL use selected-workspace signing; authorized isolated dev launches SHALL use the separate referenced dev store. Build SHALL continue without manual files or prompts. Read-only status and tool installation SHALL NOT create identities. No store/release signing workflow SHALL be introduced.

#### Scenario: First local build
- **WHEN** tools are ready, the selected app's signing directory does not exist and the launch is not an isolated dev launch
- **THEN** Build creates its private identity in the selected workspace and continues using that identity
- **AND** the existing build dialog log contains one creation line naming the package ID and one location/backup line, without a new dialog, button, toast or user step

#### Scenario: First isolated development build
- **WHEN** an authorized isolated dev launch has no existing dev identity binding and its required tools are ready
- **THEN** explicit Build creates a private identity in the original XR Build home's keys/dev store and uses its checked reference without copying secrets into the sandbox or reading real signing material
- **AND** dev status logs contain only sanitized creation or reuse status, not identity paths, passwords, aliases or stored metadata

#### Scenario: Read-only readiness before first build
- **WHEN** prerequisites are checked for an app with no identity directory
- **THEN** no signing files or locks are created and the signing row simply shows ready without requiring Setup solely for signing

#### Scenario: Identity becomes ready
- **WHEN** the checklist is checked after automatic creation
- **THEN** the signing row simply shows ready; normal creation/location notes remain only in the build log and isolated-dev notes remain sanitized status only

#### Scenario: Tools are not ready
- **WHEN** the app lacks a signing identity and its required toolchain is missing
- **THEN** Setup still reports the missing tools and no signing identity is generated or tool implicitly downloaded

### Requirement: Existing headset identities are never replaced

A complete usable identity SHALL be reused unchanged. Any existing partial, invalid, mismatched, linked, shared or unsafely owned identity SHALL refuse Build before content staging with actionable preservation guidance. Automatic generation SHALL NOT repair, replace, adopt or delete existing identity material, including an empty pre-existing package directory.

#### Scenario: Complete existing identity
- **WHEN** a complete identity has a matching keystore, private-key alias and password
- **THEN** repeated Builds reuse the original bytes and signing certificate without regenerating the identity

#### Scenario: Partial or invalid identity
- **WHEN** either required file is missing, malformed, empty, mismatched, shared, linked or unsafe, or only an empty package directory exists
- **THEN** Build stops before content staging with the safe preservation diagnostic inherited from signing preflight and leaves every existing file unchanged

#### Scenario: Concurrent first builds
- **WHEN** two builds attempt to create the same absent app identity
- **THEN** only one identity is published and the other build reuses the complete published identity or reports that creation is busy without overwriting anything

#### Scenario: Unknown previous installations
- **WHEN** a new identity is created after the person has lost all local identity files
- **THEN** guidance states that an already installed app signed with another identity cannot be updated with this identity

### Requirement: Atomic private signing lifecycle

New identities SHALL use a cryptographically strong random password and current-user-only storage permissions. Generation SHALL publish only a validated complete pair atomically. Cancellation, failure or interruption SHALL leave no usable half-identity at the final path; uncertain leftovers SHALL be explicitly reported and SHALL NOT trigger silent replacement. Passwords SHALL NOT enter logs, errors, command lines or child process arguments.

#### Scenario: Secret transport
- **WHEN** identity generation, identity validation or package signing invokes an external tool
- **THEN** passwords pass only through a private input channel, never process arguments or logs, including failed-tool output

#### Scenario: Restricted storage
- **WHEN** a new identity or its temporary generation is created
- **THEN** only the current user has ordinary access to its directory and files, and failure to enforce permissions stops generation before writing secrets

#### Scenario: Failed or interrupted generation
- **WHEN** generation fails, is cancelled or is interrupted before atomic publication
- **THEN** the final identity path remains absent and owned temporary material is cleaned or clearly reported as interrupted, without deleting foreign or uncertain state

#### Scenario: Failure after publication
- **WHEN** identity creation succeeds but the subsequent package build fails
- **THEN** the complete identity is retained and a retry uses the same identity

### Requirement: Signing material stays outside delivery and snapshots

Signing storage, temporary generations and passwords SHALL NOT enter version control, packaged apps, source exports, delivery snapshots or automatically copied development workspaces. Copying SHALL omit signing storage before reading contents. Isolated dev continuity SHALL use a separate private store by reference, not a retained full backup. Guidance SHALL explain private backup and explicit reset costs without mixing real and dev signing.

#### Scenario: Development snapshot
- **WHEN** a workspace containing signing storage is copied or refreshed for isolated development
- **THEN** real and dev permanent and temporary signing storage is skipped without generic copy code reading its files, and supported old dev identity bytes are committed through the narrow migration before their redundant snapshot copies are removed

#### Scenario: Delivery leak attempt
- **WHEN** package or source inputs attempt to include a signing file, secret file or signing generation
- **THEN** delivery excludes private non-input storage or refuses an explicitly selected sensitive input before publishing an artifact

#### Scenario: Backup guidance
- **WHEN** the person reads local headset signing guidance
- **THEN** it identifies both normal identity files and their selected-workspace directory, recommends a private encrypted backup outside snapshots and Git, and explains that losing the key requires uninstalling the old app before installing a newly signed build
- **AND** it distinguishes local-development identities from separately managed store/release credentials and policies

#### Scenario: Disposable dev storage and explicit identity reset
- **WHEN** the person follows isolated-dev cleanup guidance
- **THEN** it explains that ordinary sandbox or backup deletion keeps the small keys/dev identity store, while a separately requested identity reset requires uninstalling headset apps signed with the removed key before a new identity's build installs

### Requirement: Platform order uses shared position slots

The panel SHALL use one saved slot order across Run and Build, mapping their platform identities through declaration data. Unmapped platforms SHALL follow mapped platforms in declaration order. Migration SHALL prefer the old Run order, then legacy shared order, then default, without writes on read.

#### Scenario: Drag across paired surfaces
- **WHEN** the person moves Headset before Desktop on Run
- **THEN** Build also places Headset before Desktop
- **AND** moving Station first on Build places Browser first on Run

#### Scenario: Quick drags and failed save
- **WHEN** two cross-surface drags overlap and the newest save fails
- **THEN** both surfaces restore the same last confirmed slot order
- **AND** a successful shared order survives a fresh browser

### Requirement: Platform dragging preserves the existing presentation

Platform dragging SHALL move order immediately on release anywhere using pointer position, retain native drag visuals and clear dragging state on completion or cancellation. Saving SHALL not replace fields or show Refreshing; a no-op SHALL not write.

#### Scenario: Release past the last tab
- **WHEN** the person drags a platform past the last tab and releases in empty space
- **THEN** the new order appears before its save reply without dimming or field replacement

#### Scenario: Cancel or remain in place
- **WHEN** the person cancels with Escape or drops at the unchanged position
- **THEN** drag indicators clear and no order write occurs

### Requirement: Paired labels retain main button geometry

Platform buttons SHALL retain main's direct labels, layout, font, centring, 6px vertical and 12px horizontal padding, and 36px normal height. Only differing Run/Build labels in a shared slot SHALL receive a minimum width equal to the rounded-up wider natural label measurement, after fonts are ready and when font or zoom changes.

#### Scenario: Switch between Run and Build
- **WHEN** Browser and Station occupy their shared slot at ordinary or narrow window width
- **THEN** their button widths and total Platform control widths match
- **AND** Desktop and Headset retain natural widths and no measurement spans appear in buttons

### Requirement: Project tools stays compact and aligned

The upper Project tools trigger SHALL use the existing three-dots icon without changing the lower gear. Its menu SHALL use preset-menu end alignment, gap and collision handling. Folder actions SHALL be first, with ellipsis labels, silent pending feedback and normal errors; plugin-folder feedback SHALL be unchanged.

#### Scenario: Open project tools on each surface
- **WHEN** the person opens Project tools on Run, Build or Publish
- **THEN** its right edge is flush with the trigger and it stays inside the card at ordinary and narrow widths
- **AND** Run opens the project folder, Build opens the package folder when available, and Publish omits the folder action

#### Scenario: Missing manifest or folder failure
- **WHEN** the project has no manifest or its folder endpoint fails
- **THEN** folder access remains available in a single-item menu and failures use the normal error message
- **AND** no project or package Opening pill appears

### Requirement: Run settings agree across fields, modal, presets and tags

A platform's existing Run fields, modal and tags SHALL use the shared saved/effective model. Preset save and comparison SHALL use normalized portable intent rather than forcing those values to equal runtime observations. Development-only fields SHALL stay out of presets and matching.

#### Scenario: Compare fields, modal, presets and tags
- **WHEN** a supported platform's fields are edited and the modal is opened
- **THEN** the fields and modal reflect the same settings, tags reflect offered effective selections and the preset stores only applicable portable intent
- **AND** switching platforms does not leak another platform's raw values

### Requirement: Run presets and parameter layout stay consistent

Browser SHALL have a first RUN section and standard preset controls like other supported platforms. Dropdowns SHALL keep standard half-row widths, with switches on a following left-packed line in Run and the modal. Fullscreen and 2D SHALL be labelled switches, retaining forced-state explanations; only Dev server SHALL remain on the Platform row.

#### Scenario: Conditional headset fields
- **WHEN** Input changes among None, Hands, Controllers and both
- **THEN** Input keeps the same half-row width, Controller models appears only for Controllers with Off first, and Hand ray appears below Input only for Hands
- **AND** the modal has the same fields immediately and no completed save leaves Input busy

#### Scenario: Development option and preset comparison
- **WHEN** the person changes only Dev server
- **THEN** it is absent from modal, preset payload and summary and does not make the preset Custom

### Requirement: Boolean tags represent enabled visible values only

A visible boolean run parameter SHALL emit its label only when true; false or hidden parameters SHALL emit no tag. Enumeration tags SHALL use actual selected value labels, not inverse boolean labels.

#### Scenario: Toggle Hand ray
- **WHEN** Hands is selected and Hand ray changes from off to on
- **THEN** the summary adds Hand ray without on/off wording
- **AND** turning it off or hiding it removes the tag

### Requirement: Surface tools reflect existing runtime support

Headset Run SHALL be disabled with an unsupported-run explanation and refused before preparation or job admission. Headset Build SHALL expose RUN and conditional LEFT/RIGHT settings with one clean header icon and no loose run controls. Debug SHALL use declared existing overlay support; Publish SHALL omit the entire lower settings card.

#### Scenario: Select a workflow surface
- **WHEN** the person selects Headset Run, Headset Build, native Debug-capable settings or Publish
- **THEN** the UI respectively refuses headset launch, offers saved build run settings, exposes only supported Debug tools, or omits lower settings
- **AND** Browser/Desktop launch availability and existing Embedded controls remain intact

### Requirement: Feature-owned tabs follow effective selections

Settings tabs SHALL exist only while their owning input or feature is selected in effective run settings, using the same mechanism on all platforms. Hiding an active tab SHALL select and remember RUN. Failed saves SHALL restore tab visibility with the field value.

#### Scenario: Edit headset Input while a mapping tab is active
- **WHEN** Controllers is unticked on Run while LEFT or RIGHT is active
- **THEN** both mapping tabs disappear immediately and RUN becomes selected without waiting for the save
- **AND** reload does not restore a hidden active tab and selecting Controllers restores the tabs after RUN

#### Scenario: Change the Headset Build preset
- **WHEN** the person switches between run presets with and without Controllers, including Custom with None
- **THEN** LEFT and RIGHT track the effective preset Input immediately
- **AND** a failed change restores their visibility together with Input

#### Scenario: Other platforms use the same feature rule
- **WHEN** Mouse or Hands is not selected in a platform's effective inputs
- **THEN** its MOUSE or HANDS settings tab is absent through the same mechanism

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

### Requirement: Headless deterministic Run behavior

Run declarations SHALL be evaluable from explicit data into field models, effective values, preset save/load/apply/compare/reset results, chips and visible settings tabs, with no DOM, browser, server or hidden IO. Identical immutable inputs SHALL give identical results. A preset SHALL be read and applied in its checked owner's namespace without the caller naming the owner.

#### Scenario: Plain Node model conformance
- **WHEN** a caller supplies a declaration, saved records, option/runtime facts and an operation to the headless model
- **THEN** it receives deterministic data without DOM shims, sleeps, hardware, network or filesystem setup
- **AND** the timed fast set starts no server and reads no files

#### Scenario: A plugin preset round trip
- **WHEN** a plugin platform's values are saved as a preset, loaded and applied, and a snapshot is then taken
- **THEN** the values are written and read under that plugin's own logical key and the restored preset is selected

### Requirement: Deterministic queued Run and platform transitions

Run save and platform-slot state SHALL expose deterministic data/event transitions with explicit effects. Selected-slot and order queues SHALL preserve confirmed state, pending intent, press/surface-switch identity and rollback ownership. Stale completions SHALL NOT replace newer choices or another project's state. No-op order changes SHALL emit no write.

#### Scenario: Failed press followed by a surface switch
- **WHEN** a platform press is followed by a surface switch and its save fails without a newer platform press
- **THEN** the shared slot rolls back to the last confirmed choice on both surfaces and the failed choice cannot be saved again merely by returning to Run

#### Scenario: Newer press and stale failure
- **WHEN** a newer platform press occurs before an older save failure completes
- **THEN** the older failure cannot undo the newer intent, and a table-driven event trace produces the same result without real delays

#### Scenario: A press during a conflict rebase
- **WHEN** a platform save gets a conflict, is rebased, and a different platform is pressed before the rebase completes
- **THEN** the rebase settles only the presses it carried, and the newer choice is written afterwards and settled by its own write

#### Scenario: Parent and child field edits
- **WHEN** removing a default deletes a parent object and queued edits subsequently set its child or sibling while a write is pending
- **THEN** the final intended subtree survives merge and acknowledgement rebasing, with rollback affecting only the still-owned failed intent

#### Scenario: Cross-surface order saves
- **WHEN** quick order changes occur across Run and Build with interleaved success, failure and refreshed layout events
- **THEN** their data-only transition trace retains one consistent shared order and ignores stale receipts without affecting selected-slot state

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

### Requirement: Models reproduce main's per-platform behavior

The headless models SHALL preserve field order, option order, defaults, locks, tooltips, chips and tab visibility except where current-platform intent, unavailable selection or the new preset store supersedes legacy behavior. Saved intent, offered controls and operation-specific runtime projections SHALL remain distinct.

#### Scenario: Before and after per-platform cases
- **WHEN** unaffected Desktop, Browser and Headset baseline cases are replayed
- **THEN** fields, defaults, chips and feature tabs retain their behavior without adding Run fields or changing Headset packaging policy

#### Scenario: A disabled external display provider
- **WHEN** an external display is saved with Fullscreen off and its provider is disabled
- **THEN** the selected display shows as unavailable, the saved Fullscreen intent is retained and Run refuses rather than launching a different display
- **AND** forced or unavailable runtime values do not change preset matching

### Requirement: Headset has one published immersive launch policy

Headset SHALL package only the app's canonical published HTTPS page using the existing Online immersive browser launcher and XR-entry request. It SHALL expose no Embedded, Framed or startup choice in UI, presets, saved output or packager input. No local WebView or bundled-content execution path SHALL remain. The verified source archive, signing identity and final-artifact integrity checks SHALL remain supported.

#### Scenario: Ordinary Headset package
- **WHEN** the person builds a current published app for Headset
- **THEN** the APK opens that HTTPS app directly in immersive XR using the existing Online launch path
- **AND** no executable built-app assets or local-content server are included, while the verified source inventory remains included

#### Scenario: Legacy Embedded setting
- **WHEN** a Headset project or preset contains an old Embedded value, including an explicit enabled value or the old implicit default
- **THEN** reading it neither rewrites storage nor reports an error, and its effective policy is Online plus Immersive
- **AND** an explicit settings or preset save omits that obsolete Headset choice without dropping other settings, and no Embedded input reaches the Headset target

### Requirement: Headset Build requires a live publication

Headset Build SHALL require a live canonical HTTPS publication of the app, read from the publication status the panel already shows for Publish. Without one, Build SHALL be disabled with a short message and an existing-style Go to Publish action, and the server SHALL refuse a direct Build request before any job starts, without publishing automatically or accepting a caller-provided launch URL. With one, Build SHALL package the launcher for that URL.

#### Scenario: Not published
- **WHEN** the app has no live publication at its selected route
- **THEN** Build is disabled and shows "Publish this app before building for Headset." with Go to Publish, which opens the app's Publish tab and starts no job

#### Scenario: Published
- **WHEN** the app's selected HTTPS route is live
- **THEN** no publication warning is shown and Build is available subject to existing toolchain, signing and job checks
- **AND** the package opens whatever is live at that URL, with no check that it matches the local source

#### Scenario: Request bypasses the page
- **WHEN** a Build request for an unpublished app reaches the server directly
- **THEN** it is refused with 409 before any job starts and the project is not rewritten

#### Scenario: Other platforms
- **WHEN** an app is built for Desktop, Browser or Station
- **THEN** their Embed choice and publication behavior are unchanged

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

### Requirement: Headset Build explains publication-owned input settings

Headset Build SHALL show one existing-style help line stating that changing its input settings or controller mappings requires re-publishing and that rebuilding the launcher alone does not apply them. This SHALL NOT introduce freshness detection, an extra publication state, automatic publishing or another Publish settings card.

#### Scenario: Changed settings on an already published app
- **WHEN** the person changes a Headset input option, Run preset or controller binding after publishing
- **THEN** Build explains that the settings require re-publishing while remaining available under the existing live-publication guard
- **AND** building alone leaves the live page unchanged

#### Scenario: Publication updates an existing launcher
- **WHEN** the person re-publishes changed input settings or mappings at the same canonical route
- **THEN** the already installed launcher uses those published settings on its next page load without an APK rebuild solely for those settings

#### Scenario: Unrelated platforms
- **WHEN** the selected Build slot is not Headset
- **THEN** its publication and input behavior is unchanged and no Headset re-publish hint is shown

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

### Requirement: Run summary chips name only selected values

The Run preset summary SHALL show chips only for values the person selected. An empty Input SHALL show no chip, while its selector still reads None. A switch MAY declare an off label shown while it is off; the Desktop and Browser 2D switch SHALL read 2D or 3D. A display provider's chip SHALL name its screen without its default mode.

#### Scenario: No input selected
- **WHEN** an app's Run Input is None on Desktop, Browser or Headset
- **THEN** the summary shows no input chip
- **AND** the Input selector and the saved inputs are unchanged

#### Scenario: Inputs selected
- **WHEN** Mouse and Keyboard are the selected inputs
- **THEN** the summary shows one Mouse, Keyboard chip in declaration order

#### Scenario: The active view mode
- **WHEN** the 2D switch is on or off on Desktop or Browser
- **THEN** the summary shows 2D or 3D respectively
- **AND** the switch, its saved preference and what Run starts behave as before

#### Scenario: A 3D display provider shown in 2D
- **WHEN** a display provider whose default mode is 3D is selected and the 2D switch is on
- **THEN** the display chip names the provider's screen without its mode and the mode chip reads 2D
- **AND** the Display selector still names the provider with its mode

#### Scenario: Earlier declarations stay valid
- **WHEN** a platform declaration still carries `emptyLabel` on a multi-select
- **THEN** it passes validation and the label is never shown
- **AND** an off label on a control other than a switch is refused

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
