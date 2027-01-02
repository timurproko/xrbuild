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

Every selectable package platform SHALL offer a content choice defaulting to Embedded. On Build, every platform with that choice SHALL use the same pill Select as Run's Cable control, with Embedded first and Published second. Embedded SHALL include the built app and run it locally. Published SHALL open the app's published address and SHALL refuse Build before a job starts when no published address exists.

#### Scenario: Default package
- **WHEN** an app is packaged without changing Embedded
- **THEN** the package contains the built app and runs without network access

#### Scenario: Unembedded package of an unpublished app
- **WHEN** Published is selected and the app has no published address
- **THEN** Build shows a publication notice with a Publish button and does not start a package job

#### Scenario: Headset Build content choice
- **WHEN** the person opens the Headset Build content dropdown
- **THEN** it lists Embedded, then Published, and selects Embedded when no choice is saved
- **AND** a previously saved checked or unchecked choice displays as Embedded or Published respectively without a migration

#### Scenario: Desktop and Station Build content choice
- **WHEN** the person opens the Build content dropdown on Desktop or Station
- **THEN** it lists Embedded, then Published, and selects Embedded when no choice is saved
- **AND** a previously saved checked or unchecked choice displays as Embedded or Published respectively without a migration

#### Scenario: Each platform keeps its own choice
- **WHEN** the person chooses Published on one platform and then selects another platform
- **THEN** the other platform shows its own saved choice, and returning shows Published unchanged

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

The Pointer tab SHALL offer Hands in Ray pointer's Mode on Headset only when Hands is selected, stored as `headset.handRay`. Hand ray SHALL default Off and SHALL NOT point at runtime without Hands enabled. Applicable Headset publication SHALL carry the admitted value. Host targets SHALL NOT stamp it.

#### Scenario: Default headset build
- **WHEN** no Hand ray is explicitly selected and Hands is on
- **THEN** Ray pointer's Mode does not include Hands and an applicable publication declares the hand ray off

#### Scenario: Hand ray turned on
- **WHEN** a person adds Hands to Ray pointer's Mode in the Pointer tab
- **THEN** working settings store the Hand ray choice and the next applicable publication declares it on

#### Scenario: Hands off
- **WHEN** the person turns Hands off after enabling Hand ray
- **THEN** Ray pointer's Mode no longer offers Hands and the applicable runtime does not point with hands

#### Scenario: Invalid value
- **WHEN** the app's `headset.handRay` or an admitted Hand ray setting is not a boolean
- **THEN** the affected validation rejects it instead of delivering an invalid value

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no Hand ray declaration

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

### Requirement: Run and Build own their platform tab orders

The panel SHALL keep separate platform tab orders for Run and Build in the workspace layout. Dragging SHALL change only the originating surface's order, not the selected platforms. An unranked platform SHALL follow ranked platforms in declaration order. A saved platform's position SHALL be retained while it is unavailable.

#### Scenario: Drag across paired surfaces
- **WHEN** the person moves Station first on Build after putting Desktop first on Run
- **THEN** Station is first on Build while Desktop remains first on Run
- **AND** moving a tab on Run does not change the order on Build

#### Scenario: Quick drags and failed save
- **WHEN** two cross-surface drags overlap and the newest save fails
- **THEN** the successful save remains on its own surface and only the unsuccessful edit rolls back to its saved order
- **AND** both last saved orders survive a fresh browser

#### Scenario: Existing workspace without separate orders
- **GIVEN** a workspace with a shared order or older platform-order preferences
- **WHEN** the person opens Run or Build before first reordering that surface
- **THEN** that surface shows the same order as before the upgrade without writing a layout file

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

### Requirement: Run presets and parameter layout stay consistent

General SHALL show applicable declared runtime fields on Run, Publish and Build. The Run card SHALL contain only Platform and Dev server settings. General SHALL use standard half-row dropdowns. Desktop and Browser SHALL place Fullscreen and Camera Projection in separate grid cells below them and retain forced-state explanations. Other declarations SHALL keep their following left-packed switch line.

#### Scenario: Conditional headset fields
- **WHEN** Headset Input changes among None, Hands, Controllers and both
- **THEN** Input keeps the same half-row width and stays alone in Display, while the Pointer tab shows the Controller switch only for Controllers and each Mode offers only the inputs Input has
- **AND** hidden rows have no placeholder and a completed save does not leave Input busy

#### Scenario: Development option and preset comparison
- **WHEN** the person changes only Dev server
- **THEN** it stays on the Run card and absent from the preset payload and match calculation

#### Scenario: Desktop and Browser general fields
- **WHEN** Desktop or Browser is selected
- **THEN** in the two-column General grid Fullscreen sits under Display or monitor in the first column and Camera Projection under Input in the second; inapplicable fields are absent rather than shown as not applicable
- **AND** the current mode follows the switch immediately: Perspective when on (non-flat), Orthographic when off, without changing the saved value merely by drawing the switch

#### Scenario: Other declarations retain grouped switches
- **WHEN** a Headset or other plugin declaration shows switches after its dropdowns
- **THEN** they start together on a left-packed line below the dropdowns even if the second dropdown is absent

### Requirement: Surface tools reflect existing runtime support

Headset Run SHALL start the app on a connected Quest, as the requirement on Headset Run describes. The lower Settings card SHALL appear on Run, Publish and Build and show only tools applicable to the current Run platform. Delivery-only fields SHALL remain in their workflow cards.

#### Scenario: Select a workflow surface
- **WHEN** the person opens Headset Run, Headset Build, native Debug-capable Settings or Publish
- **THEN** the panel respectively shows the Quest status and Connection switch, keeps launcher-only settings on Build, exposes supported Debug tools, or shows lower Settings alongside publication fields
- **AND** Browser/Desktop launch and target-specific Embedded behavior are not changed by moving the controls

### Requirement: Feature-owned tabs follow effective selections

Settings SHALL hide feature sections and rows that are inapplicable to the current Run platform and its inputs. The App card SHALL remain visible independently of the Settings tabs. If an active feature tab disappears, the panel SHALL select a visible fallback. A failed edit SHALL restore the accepted field values and their feature visibility.

#### Scenario: Edit headset Input while a mapping tab is active
- **WHEN** Controllers is unticked in General while the App card shows controller mappings
- **THEN** both mappings disappear from App, App stays visible and General stays selected with Input available
- **AND** enabling Controllers restores the mapping groups inside App, not as separate tabs

#### Scenario: Change the Headset Build preset
- **WHEN** the person applies a current-platform preset with different Controller intent while on Build
- **THEN** the applicable mapping groups in App follow that intent
- **AND** a refused change restores the prior input and groups without changing the Build target

#### Scenario: Other platforms use the same feature rule
- **WHEN** Mouse or Hands is not applicable to the effective input or platform
- **THEN** its settings tab is absent with no not-applicable state, and a formerly selected hidden tab is not restored on reload without being selected again

### Requirement: Run and Build choose their platform separately

Run SHALL keep the selected slot (Desktop, Headset, or Browser). Build SHALL keep the app's own build target (Desktop, Station, Headset). Neither choice SHALL change the other. Lower Settings SHALL read the Run platform on Run and Publish, and on Build the platform the build target runs as. Preset operations SHALL NOT select a platform.

#### Scenario: Switch surface after choosing a platform
- **WHEN** the person selects Browser on Run and Station on Build, then switches surface and reloads
- **THEN** Run still shows Browser and Build still shows Station
- **AND** the Run platform is not saved by the Build choice, and the build target is not saved by the Run choice

#### Scenario: Build shows the Desktop tabs for Station
- **WHEN** Station or Desktop is the build target while Run is on Browser
- **THEN** the Runtime card on Build shows Desktop's tabs, including Debug, Render and Hands, from its first frame and after reload
- **AND** an edit there is saved to Desktop's values, and Build and Export package them with the Debug overlay

#### Scenario: A surface does not offer the slot's platform
- **WHEN** the saved build target is not offered on Build
- **THEN** Build shows its first platform without changing the saved Run platform or the Run preset list

#### Scenario: Saving the platform fails
- **WHEN** a platform save is refused
- **THEN** cards and Settings return to the accepted platform and do not leave a menu bound to the refused choice

#### Scenario: Browser settings with a Station target
- **WHEN** the active Run slot is Browser and the build target is Station, including after reload
- **THEN** Run shows and starts Browser's values and presets, and Build and Export admit Desktop's values as their own Build view shows them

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

### Requirement: Deterministic queued Run and platform transitions

Run save and platform-slot state SHALL expose deterministic data/event transitions with explicit effects. Selected-slot and order queues SHALL preserve confirmed state, pending intent, press/surface-switch identity and rollback ownership. Stale completions SHALL NOT replace newer choices or another project's state. No-op order changes SHALL emit no write.

#### Scenario: Failed press followed by a surface switch
- **WHEN** a Run platform press is followed by a surface switch and its save fails without a newer platform press
- **THEN** the Run slot rolls back to the last confirmed choice and the failed choice cannot be saved again merely by returning to Run
- **AND** a failed Build press puts back no Run slot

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
- **THEN** their data-only transition trace retains independent orders and ignores stale receipts without affecting selected-slot state

#### Scenario: Presses on both surfaces
- **WHEN** a Run press is followed by a Build press while the first save is pending
- **THEN** the Build press is saved after the first lands, and neither choice replaces the other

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

### Requirement: Headset supports embedded and published immersive launch

Headset SHALL offer embedded and published immersive launch modes through Meta's browser, without using a local Android WebView. Both modes SHALL preserve the source archive, signing identity and final-artifact integrity checks.

#### Scenario: Ordinary Headset package
- **WHEN** the person builds a current published app for Headset with Embedded off
- **THEN** the APK points its launcher at that HTTPS app with the existing XR-entry request, independently of local Headset Run
- **AND** the verified source inventory remains included without executable built-app assets or a local-content server

#### Scenario: Legacy Embedded setting
- **WHEN** a Headset project contains an Embedded choice
- **THEN** reading and saving preserves that choice without dropping other settings
- **AND** an absent choice selects Embedded by default

#### Scenario: Embedded Headset package
- **WHEN** the person builds a Headset package with Embedded on
- **THEN** the APK includes the verified built app and opens it in Meta's immersive browser through its own localhost server with the XR-entry request
- **AND** it serves an association naming its package and signing certificate

#### Scenario: Local server isolation
- **WHEN** another host, a traversal path or a method other than GET or HEAD is requested
- **THEN** the server refuses the request and serves no outside file
- **AND** valid localhost requests support byte ranges and appropriate media types

#### Scenario: Stable origin and lifecycle
- **WHEN** the same package ID is built at another version
- **THEN** its localhost port stays unchanged and its service lasts for the browser task
- **AND** a conflicting port stops launch rather than opening another server

### Requirement: Published package builds require a live publication

A package that opens a published page SHALL require a live canonical HTTPS publication of the app. Without one, Build SHALL show the platform-specific Publish notice and the server SHALL refuse a direct Build request before any job starts. Embedded packages SHALL NOT require publication or show that notice.

#### Scenario: Not published
- **WHEN** the app has no live publication and Embedded is off
- **THEN** Build shows "Publish this app before building for Headset." on Headset, with a Publish button, and no package job starts

#### Scenario: Published
- **WHEN** the app's selected HTTPS route is live
- **THEN** no publication warning is shown and Build is available subject to existing toolchain, signing and job checks
- **AND** an online package opens whatever is live at that URL, with no check that it matches the local source

#### Scenario: Request bypasses the page
- **WHEN** an online Build request for an unpublished app reaches the server directly
- **THEN** it is refused with 409 before any job starts and the project is not rewritten

#### Scenario: Other platforms
- **WHEN** an app is built for Desktop, Browser or Station
- **THEN** the Publish notice appears only when Embedded is off and the app is unpublished

#### Scenario: Embedded without publication
- **WHEN** Embedded is on and the app has no publication
- **THEN** Build does not require a published destination and no publication notice is shown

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

### Requirement: Headset Build preserves settings delivery

Headset package settings SHALL retain their publication and Embedded behavior without displaying settings-update guidance in Build. Build SHALL retain the existing unpublished notice when the package opens a published page and the app is unpublished.

#### Scenario: Changed settings on an already published app
- **WHEN** the person changes a Headset input option, Run preset or controller binding after publishing and selects published mode
- **THEN** Build does not display a re-publishing hint and remains available under the existing live-publication guard
- **AND** building alone leaves the live page unchanged

#### Scenario: Publication updates an existing launcher
- **WHEN** the person re-publishes changed input settings or mappings at the same canonical route
- **THEN** the already installed launcher uses those published settings on its next page load without an APK rebuild solely for those settings

#### Scenario: Unrelated platforms
- **WHEN** the selected Build slot is not Headset
- **THEN** its publication and input behavior is unchanged and no settings re-publishing hint is shown

#### Scenario: Embedded settings change
- **WHEN** the person changes applicable settings and selects Embedded on Headset
- **THEN** Build does not display a settings-update hint and a rebuilt package is needed to apply them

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

An explicit unavailable display, monitor, input, tracker or other applicable selection SHALL stay saved and selected, with `<name> (not available)` shown where it is chosen. It SHALL NOT change preset matching or silently run with a substitute. Run SHALL refuse with a specific reason until the selection is available or deliberately changed, without a fallback confirmation path. A saved Hand input is left out where it cannot run instead.

#### Scenario: Provider is disabled or absent
- **WHEN** a Desktop preset still selects an unavailable display
- **THEN** Run is blocked with the display reason; it does not select Desktop or another display, even on a direct request

#### Scenario: Monitor disappeared
- **WHEN** the selected local monitor is no longer present
- **THEN** the dropdown retains the unavailable choice and Run does not use a different monitor or coerce the choice to index zero

#### Scenario: Browser unsupported Hand provider
- **WHEN** Browser still selects Hand but the selected provider does not support Browser
- **THEN** Input does not list Hands, and Run starts without hand input with one log line saying the tracker does not run in the browser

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

### Requirement: Headset Run starts the app on a connected Quest

With Headset selected, Run SHALL open the local app on one authorized headset over Cable or ADB over Wi-Fi, without Publish or package Build. It SHALL use app-owned reverse mappings and the admitted Run settings and bindings. The browser offers manual entry; a verified development launcher attempts entry automatically and falls back to the browser. Run SHALL report and retire a browser launch that misses its startup deadline. Stop SHALL revoke the run and release what it owns.

#### Scenario: Run by cable
- **WHEN** a headset is on the cable and the person presses Run with Dev server off
- **THEN** the panel uses current built output or prepares stale output, without a package build or publication, and the chosen path opens the app

#### Scenario: Run with the dev server
- **WHEN** the person presses Run with Dev server on and an authorized headset
- **THEN** the panel starts the app from source; the browser page offers Enter, or the verified launcher attempts automatic entry

#### Scenario: Android starts the activity but the app does not draw
- **WHEN** an automatic launch does not complete an admitted immersive draw within its bounded startup window
- **THEN** the panel logs the last known startup stage, retires that attempt and falls back to the browser path

#### Scenario: Browser launch does not reach an admitted page
- **WHEN** Android accepts the browser launch, directly or after automatic fallback, but the app does not check in before the deadline
- **THEN** the panel ends the attempt, releases its routes and Dev server, and shows the last confirmed stage with Retry in the app’s Run card

#### Scenario: Retry after a failed browser launch
- **WHEN** the person selects Retry after the failure
- **THEN** the panel uses the normal Run checks and current settings to start a fresh attempt that cannot accept reports from the failed run

#### Scenario: Launch diagnostics
- **WHEN** an automatic or browser launch advances, falls back, or fails
- **THEN** the panel logs the path and observed checkpoints, including the last confirmed stage on failure, without logging private launch data

#### Scenario: Browser waits for Enter
- **WHEN** the browser has loaded the current run but the person has not entered immersive mode
- **THEN** the panel can display Running for the loaded page, without treating it as proof of a draw or enabling controls that require an immersive frame

#### Scenario: Stale status report
- **WHEN** a page from a cancelled or replaced launch reports an immersive frame
- **THEN** the report cannot make the current launch ready or revive the cancelled launch

#### Scenario: Stop
- **WHEN** the person presses Stop during launch or after the page loads
- **THEN** the admitted page loses permission to enter, its session is asked to end, the panel attempts to close its owned target, and its routes and dev server are released without force-stopping the headset browser or closing unrelated app tabs

### Requirement: Headset Run offers Dev server and a connection choice

The Headset Run tab SHALL show the connection's status and let the person pick Cable or Wi-Fi and toggle Dev server. While the selected transport's status is read, the connection dropdown SHALL show a spinner for its chevron and no status pill; Run stays off until a usable device is confirmed, except that Run stays on for a remembered Wi-Fi Quest that is not answering. A late reply for another selection SHALL NOT activate Run or display a runtime Install offer.

#### Scenario: No Quest
- **WHEN** no authorized headset is connected over the chosen connection and, for Wi-Fi, this PC has reached no Quest over Wi-Fi before
- **THEN** the status reads Disconnected and Run is off with the reason in its tooltip; on Cable the pill offers Refresh USB connection and pressing it checks again, while Wi-Fi keeps its status reason in the pill tooltip

#### Scenario: Remembered Wi-Fi Quest not answering
- **WHEN** Wi-Fi is chosen and the Quest this PC reached over Wi-Fi before does not answer
- **THEN** the status reads Disconnected and names the wait in its tooltip, Run stays on, and no Runtime badge or runtime Install offer shows

#### Scenario: Quest not plugged in
- **WHEN** adb is installed and no headset is plugged in
- **THEN** the Run tab shows no setup warning, only the status and Run's tooltip

#### Scenario: A switch between Cable and WiFi
- **WHEN** the person opens the Run tab with Headset chosen, chooses Headset, or switches between Cable and Wi-Fi
- **THEN** the connection dropdown shows a spinner in place of its chevron and reports itself busy, screen readers hear Refreshing, nothing shows beside Platform, and the status pill appears once the read ends

#### Scenario: No adb installed
- **WHEN** Headset setup has installed no adb and its platform-tools step can install on this PC
- **THEN** the Run tab offers Install with an explanation under the Platform row and hides connection controls while the tools are missing

#### Scenario: Install adb from the Run tab
- **WHEN** the person presses Install and accepts the Android SDK licence
- **THEN** Headset setup installs platform-tools, and the panel refreshes the connection from a fresh read without a restart

#### Scenario: No adb and no installable step
- **WHEN** Headset setup has installed no adb and its platform-tools step cannot install on this PC
- **THEN** a warning under the Platform row explains the tools dependency and names where to install it

#### Scenario: USB debugging not allowed
- **WHEN** a headset on the cable lists as unauthorized
- **THEN** the warning asks to allow USB debugging in the headset, and a cable run is refused with that reason

#### Scenario: Dev server
- **WHEN** Dev server is on and the person edits the app's source
- **THEN** an in-place update reaches the existing page and a full reload requires a new entry and an admitted draw

#### Scenario: Wi-Fi
- **WHEN** the person chooses Wi-Fi and plays with a headset available on the cable
- **THEN** the panel can enable its Wi-Fi transport and save the address for reconnecting without the cable

#### Scenario: Brief cable inventory loss
- **WHEN** a cable check temporarily fails to list a ready headset but a bounded fresh read finds one authorized headset
- **THEN** the panel does not publish an intervening Disconnected state, and Play can use the freshly confirmed cable transport

#### Scenario: Persistent cable loss
- **WHEN** fresh cable checks still find no usable headset after bounded confirmation
- **THEN** the panel reports the disconnection or diagnostic and Play cannot start from a cached device

#### Scenario: Optional runtime check is still pending
- **WHEN** the cable is confirmed but the optional development runtime check has not answered
- **THEN** the panel does not report Disconnected or offer Install based on the missing answer

#### Scenario: Cable headset confirmed asleep
- **WHEN** an authorized headset on the cable reports that it is asleep
- **THEN** the existing status pill reads Asleep in its warning tone without a wake command or a new restriction on Play

#### Scenario: Power is unknown or awake
- **WHEN** the authorized cable headset is awake or its power reading is inconclusive
- **THEN** status does not show Asleep from that reading and the connection still follows the separate cable check

### Requirement: Headset setup pins Android platform-tools

Headset setup SHALL include a step that installs a pinned Android platform-tools release into the plugin's tools folder after the person accepts the Android SDK license, from its Setup checklist or from the Run tab's Install. The panel SHALL run only that adb, or while that step has not run the adb in the Android SDK Headset setup installed, and SHALL NOT look for one on the PC's path or in another tool's folder.

#### Scenario: Install platform-tools
- **WHEN** the person accepts the license and installs the step
- **THEN** the pinned download's checksum is verified and installed, and the step reads ready

#### Scenario: Install refused without the license
- **WHEN** the Run tab's install is asked for without the accepted license, or after the step is installed
- **THEN** the panel refuses it and installs nothing

#### Scenario: Android SDK adb
- **WHEN** Headset setup installed its Android SDK but not the platform-tools step
- **THEN** the panel finds the Quest with the SDK's platform-tools adb, and uses the platform-tools step's adb once that is installed

### Requirement: Headset Run prepares a local immersive runtime explicitly

Headset Run SHALL offer an optional development launcher install only on a usable headset where supported. Installation requires explicit acceptance of the runtime licence, the provisioned toolchain and verified pinned helper bytes. The local launcher is signed separately from app packages. Play SHALL NOT install dependencies, change browser permissions or replace a launcher belonging to another PC.

#### Scenario: Runtime missing on an authorized headset
- **WHEN** the panel can use the headset but its optional development launcher is missing
- **THEN** the connection status stays visible, Install is offered when supported, and Play can use the browser without installing it

#### Scenario: Install fails verification
- **WHEN** the provisioned helper does not match the pinned release
- **THEN** setup reports the verification failure and installs nothing on the headset

#### Scenario: Runtime ready
- **WHEN** the headset already has this PC's verified development launcher
- **THEN** Play reuses it and attempts automatic entry through the scoped local gateway, without an app package build

### Requirement: Headset Dev server reloads return to immersive rendering

A supported in-place development update SHALL leave the current immersive session running. A full reload SHALL require an admitted draw from the current page; the optional launcher attempts re-entry and the browser page offers Enter again. Pending reopen work SHALL NOT restart a stopped run.

#### Scenario: In-place update
- **WHEN** the dev server updates the app in place
- **THEN** the app displays the update in its current session without launching the runtime again

#### Scenario: Full reload
- **WHEN** a dev server change requires a full page reload
- **THEN** the updated document enters through its current launch path and the panel accepts only a fresh draw for that document

#### Scenario: Stop during reload
- **WHEN** the person presses Stop while a reload is pending
- **THEN** the pending reload cannot reopen the app and its routes are removed

### Requirement: Local Headset Run keeps bounded startup timings

The panel SHALL record fixed startup milestones and keep up to twenty timing summaries per panel port in local application data. The history SHALL omit app identifiers, launch URLs, device identifiers, command output and admission receipts.

#### Scenario: Startup reaches a conclusion
- **WHEN** a traced launch first draws, stops before drawing or fails
- **THEN** the newest summary records the outcome and measured stages without private launch data

### Requirement: An early confirmed launcher crash can retry once

A fresh matching browser crash before the launcher loads its document SHALL permit one retry with a new run lease while Play is still active. The panel SHALL NOT retry solely because a headset is quiet or asleep, or attempt to dismiss the system crash dialog.

#### Scenario: Second early crash
- **WHEN** the retry also encounters a confirmed startup crash
- **THEN** the panel retires the retry and tries the manual browser path, which can still be blocked by the system crash dialog

### Requirement: Hand input is left out where it cannot run

A saved Hand input whose tracker cannot run on the platform SHALL stay saved but hidden. A managed Run SHALL start without hand input and say why once in its log, using no other tracker. Publish, Build and Export keep their own Hand rules.

#### Scenario: Hand tracker is missing or disabled
- **WHEN** the selected Hand tracker is missing or disabled
- **THEN** Run starts without hand input and its log names the reason once; it uses no other tracker, and Publish still refuses

### Requirement: Headset packages open immersive in Meta's browser

A Headset package SHALL open either the embedded app on localhost or its published page through Meta's Android Browser Helper, with its focus activity, `horizonos.pwa.APP_MODE` set to `immersive` and the VR launcher category. The helper SHALL be acknowledged in Setup, digest-checked before every build and never stored in the repository. Both modes SHALL retain the source archive; only Embedded SHALL carry an executable copy of the app.

#### Scenario: Package of a published app
- **WHEN** the person builds a headset package with Embedded off for a published app
- **THEN** the package declares Meta's helper, the immersive app mode and the VR launcher category, and opens the published address. Build downloads nothing: it reuses the verified helper from Setup's cache and runs Gradle offline from the Packaging library's read-only dependency cache

#### Scenario: Setup before first use
- **WHEN** the person installs Meta's helper in Setup
- **THEN** Setup requires acknowledging its license first and records the verified copy, and the Packaging library step stays unavailable until then

#### Scenario: Helper not installed
- **WHEN** Setup has not recorded Meta's helper or the recorded copy fails its digest, including on a hand-made toolchain
- **THEN** Setup shows the helper step as not ready, and Build refuses before removing any earlier package, using only a cache-only digest check

#### Scenario: An older managed offline cache
- **WHEN** Setup checks a managed Packaging library cache that was not warmed for the pinned helper
- **THEN** it marks the library row not ready, offers its existing license-gated Install action once the prerequisites and helper are verified, and marks the row ready after a successful refresh. Status checks download nothing and do not require a custom toolchain or an already-current cache to refresh

#### Scenario: Repair a corrupt managed helper
- **WHEN** the person acknowledges the helper license and runs its Setup step with a corrupt regular file at the managed path
- **THEN** Setup replaces that copy only after verifying the downloaded bytes against the pin. A failed verification or cancellation before replacement preserves the existing copy

#### Scenario: A linked helper path
- **WHEN** the helper file or an ancestor is a link, or the helper file has multiple hard links
- **THEN** the installer refuses without deleting the link or changing its target

#### Scenario: Helper differs from its pin
- **WHEN** the cached helper does not match the pinned digest
- **THEN** Build stops before Gradle and says so

#### Scenario: Site does not serve the package association
- **WHEN** the published site's `assetlinks.json` lacks the package and signing certificate
- **THEN** Meta's browser closes the page, so the publisher's association record for that package must exist before the package is installed

#### Scenario: Updating an installed package
- **WHEN** a later version is built with the same package ID and signing key
- **THEN** it installs over the earlier version with a higher version code

### Requirement: Headset Input changes while the app runs

While a Headset app runs, Input SHALL stay editable and a change SHALL apply to that run only, without saving it or starting a new session. Every Headset Run SHALL request hand tracking as an optional session feature, stamp the WebXR hand policy, admit the saved Hands preset and stage the controller model files, whatever Input was saved. Build and Publish SHALL request only what the saved Input asks. The same app run on Desktop or Browser SHALL keep Input locked.

#### Scenario: Hands turned on while the app runs
- **WHEN** the saved Input is Controllers only and the person ticks Hands while a Headset app runs
- **THEN** tracked hands drive the app within about a second, the Pointer tab shows Hand ray, the saved Hands preset's correction applies, and after Stop Input shows the saved values again

#### Scenario: Controllers turned off and on while the app runs
- **WHEN** the saved Input is Controllers only, a controller's ray and Realistic model are visible, and the person unticks then ticks Controllers while the app runs
- **THEN** its ray and model disappear and then return with Realistic models available, and a press made while it was off does nothing

#### Scenario: Build keeps the saved Input
- **WHEN** Hands is off in the saved Input and the app is built or published
- **THEN** the page does not ask for hand tracking and reads no hands

#### Scenario: Another run keeps Input locked
- **WHEN** the app runs on Desktop or Browser
- **THEN** Input stays locked while it runs

### Requirement: Cable connection refresh

The panel SHALL freshly check Cable inventory on selection, after its own debugging-mode transitions, and on an explicit refresh. An explicit refresh SHALL coalesce concurrent requests, SHALL place a remaining miss with Windows' USB device list and SHALL recover it only when no Run, job or diagnostic test uses the debug bridge. A fresh authorized inventory, not command success, SHALL determine connection status.

#### Scenario: Cable is selected again
- **WHEN** Cable is selected after another connection
- **THEN** a fresh Cable inventory replaces cached results and older responses cannot decide the current status

#### Scenario: Disconnected Cable is refreshed
- **WHEN** the person activates the Disconnected Cable status with pointer or keyboard
- **THEN** the pill shows Refreshing in place, suppresses duplicate activation and announces the resulting status or a useful inline diagnostic

#### Scenario: Known offline USB device
- **WHEN** a fresh inventory identifies the previously confirmed headset as the sole offline USB device and no Run or device job is active
- **THEN** the panel may issue one serial-scoped host reconnect and checks inventory again before reporting the result

#### Scenario: Windows still lists the debugging interface
- **WHEN** the inventory lists no USB headset, Windows lists the headset's debugging interface as working and nothing uses the debug bridge
- **THEN** the panel restarts the host debug bridge server and reads Cable again before reporting the result

#### Scenario: Windows lost the headset that answers over Wi-Fi
- **WHEN** Windows lists the headset without its debugging interface, with a USB error or not at all, exactly one headset answers over Wi-Fi and nothing uses the debug bridge
- **THEN** the panel asks that headset to restart debugging in USB mode and reads Cable again before reporting the result

#### Scenario: No software recovery fits
- **WHEN** a miss remains with the headset missing from Windows, listed without its debugging interface, listed with a USB error, or the debug bridge in use
- **THEN** the inline diagnostic names that case and the one step a person can take in one short line

#### Scenario: Recovery cannot safely target USB
- **WHEN** USB is ambiguous, unauthorized, healthy or unconfirmed, the Windows list is unreadable, or a Run, job or diagnostic test uses the debug bridge
- **THEN** the panel does not issue a reconnect, restart the shared server or switch device mode, and it never resets Windows devices

#### Scenario: Every refresh is logged
- **WHEN** the person activates the Disconnected Cable status
- **THEN** the panel log records the inventory, the debug bridge server's version and origin, Windows' USB list, the case, the action and the result, with serials and addresses replaced

#### Scenario: Inventory is unavailable
- **WHEN** the Cable inventory cannot be read
- **THEN** the panel reports that it could not check the connection rather than claiming the headset was unplugged

### Requirement: Headset Mode changes during an eligible local Run

A managed Headset Run that supports alpha-blend AR and allows passthrough background switching SHALL use one immersive AR session for both MR and VR appearances, including when saved Mode starts as VR. VR SHALL draw an opaque app background from its first immersive frame; MR SHALL reveal the room behind the app. A change SHALL not end the session or save the temporary appearance. Build, Publish and packaged apps SHALL retain their saved Mode behavior.

#### Scenario: Confirm a live choice
- **WHEN** a person chooses the other Mode during an eligible Run
- **THEN** only Mode is temporarily disabled, its last confirmed value remains visible with Refreshing, and the new value appears after the current headset document reports a matching drawn XR frame

#### Scenario: A request times out
- **WHEN** the current headset document does not confirm a requested Mode within the bounded wait
- **THEN** the panel retains the confirmed value, shows a warning, expires undelivered work, and reconciles the actual drawn appearance before another choice can be made

#### Scenario: A document or panel reloads
- **WHEN** the headset page or panel reloads while a Run continues
- **THEN** Mode is reconciled with the current document, stale work from an earlier document cannot be applied, and a switch already in flight in that document is observed rather than cancelled by another panel

#### Scenario: Stop
- **WHEN** the Run stops after a live choice
- **THEN** pending work is discarded and Mode returns to the saved next-Run value

#### Scenario: Passthrough is unavailable
- **WHEN** an app opts out of passthrough background switching or the browser does not support AR
- **THEN** Mode is unavailable with its reason and an unsupported AR browser keeps native VR

#### Scenario: AR entry is refused
- **WHEN** AR entry is denied or does not yield alpha blending
- **THEN** the app does not silently downgrade and offers a deliberate Enter VR action in the headset

### Requirement: Headset VR Environment is portable

The saved Headset Environment SHALL be a Headset-only portable value (an sRGB color); an absent value SHALL mean the app's own background. Run, Build and Publish SHALL stamp it with the headset output for VR, and a fixed MR delivery SHALL stamp none.

#### Scenario: Legacy HDR value

- **WHEN** the stored value carries a view or preset
- **THEN** it is ignored and the color, if any, applies

### Requirement: Runtime draws the Environment only where it owns the background

The runtime SHALL draw the chosen Color behind content only when VR is selected, the app sets no `scene.background` and the passthrough-background opt-out is not set; it SHALL NOT change app lighting or renderer values. A drawn frame SHALL confirm a live choice only when that frame drew it, and the headset photo SHALL include the Color in both eyes.

#### Scenario: Output or session changes

- **WHEN** a pick is still unconfirmed when Output changes, the immersive session ends or eight seconds have passed since it was picked
- **THEN** it is not admitted, served, drawn or confirmed, a reply read before the last session ended, or one the host gave to another page, changes nothing (neither a pick it carries nor its omission), and the last confirmed color stays

#### Scenario: App background

- **WHEN** the app sets its own `scene.background`
- **THEN** the chosen Color is not drawn

#### Scenario: MR fallback

- **WHEN** the saved Output is MR and the browser runs native VR
- **THEN** no Environment is drawn or confirmed
