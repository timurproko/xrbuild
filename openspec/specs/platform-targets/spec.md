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

An app SHALL carry a headset setting for Hands and Controllers, both on when unset, shown as checkboxes in the headset Build tab. Headset packages and publications of headset apps SHALL stamp both values into the page for the runtime. Host targets SHALL NOT read or stamp it.

#### Scenario: Default headset build
- **WHEN** a headset app with no headset setting is built
- **THEN** the Build tab shows Hands and Controllers checked and the page declares both inputs on

#### Scenario: Controllers turned off
- **WHEN** the author unchecks Controllers for a headset app
- **THEN** the app's headset setting stores controllers off and the next headset build declares controllers off

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no headset input declaration

### Requirement: Headset hand ray setting

An app SHALL carry a headset Hand ray setting, off unless set to `true`, shown as a checkbox in the headset Build tab
and disabled while Hands is off. Headset packages and publications SHALL stamp it with the declared hands and
controllers inputs; it SHALL be on in the runtime only with hands on. Host targets SHALL NOT read or stamp it.

#### Scenario: Default headset build
- **WHEN** a headset app with no Hand ray setting is built
- **THEN** the Build tab shows Hand ray unchecked and the page declares the hand ray off

#### Scenario: Hand ray turned on
- **WHEN** the author checks Hand ray for a headset app
- **THEN** the app's headset setting stores `handRay: true` and the next headset build declares the hand ray on

#### Scenario: Hands off
- **WHEN** a headset app stores `handRay: true` and turns Hands off
- **THEN** the Hand ray checkbox is disabled and the runtime does not point with hands

#### Scenario: Invalid value
- **WHEN** an app's `headset.handRay` is not a boolean
- **THEN** manifest validation reports `headset.handRay` and the app is not built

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

Each platform's Run fields, preset modal, saved preset values and summary tags SHALL reflect the same effective selections. Development-only fields SHALL stay out of presets and Custom comparison.

#### Scenario: Compare fields, modal, presets and tags
- **WHEN** any supported platform's fields are edited and its preset modal is opened
- **THEN** fields and modal match immediately, preset keys match except development-only fields, and tags equal visible normalized selections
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
Run and Build SHALL show one selected platform per project, matched by slot of the shared slot table: Desktop with Desktop, Headset with Headset, Browser on Run with Station on Build. The selection SHALL apply when switching surface without showing the old one, persist across reloads, and be stored once in place of the per-surface choices, read from the Run choice first until first set.

#### Scenario: Switch surface after choosing a platform
- **WHEN** the person selects Headset on Run, or Station on Build, and switches surface
- **THEN** the other surface shows Headset, or Browser, from its first frame, with its fields, tabs, chips and presets
- **AND** the selection is the same after a reload

#### Scenario: A surface does not offer the slot's platform
- **WHEN** the selected slot's platform is not offered on a surface for this project
- **THEN** that surface shows its first platform without changing the shared selection, and going back restores the slot's platform

#### Scenario: Saving the platform fails
- **WHEN** a platform save fails or is refused
- **THEN** both surfaces show the previous platform again

### Requirement: Shared platform Run declaration

Each supported platform SHALL have one ordered, checked Run declaration covering parameters, controls, options, defaults, conditions, presets, summaries, safe bindings, capabilities and feature tabs in an owner-bound registry. Page fields, snapshots, preset application, selected-preset and preference keys, defaults, summaries, feature sections, preset lifecycle and server presets SHALL consume that declaration without per-platform factories or copied parameter lists.

#### Scenario: Desktop and Browser use the public shape
- **WHEN** either built-in platform's Run declaration is read from the registry
- **THEN** it passes the same validation as a declaring plugin and reproduces main's fields, options, defaults, locks and preset keys

#### Scenario: Server presets follow the declaration
- **WHEN** a Run preset is saved, validated, classified or used by Build or Export
- **THEN** its parameters and stored keys come from the owning platform's checked declaration and bindings, without a fixed per-platform key list

#### Scenario: Page fields and feature sections share declared behavior
- **WHEN** a platform's Run fields, Run dialog fields or feature settings sections are rendered
- **THEN** their parameters, defaults, labels, locks and conditions come from the checked declaration of the platform's registry owner
- **AND** existing per-consumer behavior, presentation, wording and storage compatibility remain unchanged, including the disabled-provider Fullscreen difference

#### Scenario: Optimistic platform saves
- **WHEN** platform presses, surface switches, Run pins or slot-order drops overlap with save acknowledgements, failures or project refreshes
- **THEN** the page follows the latest owned optimistic state and rolls back when that intent fails
- **AND** older completions cannot settle a newer request or change another project's selection

#### Scenario: Preset menu lifecycle follows the declaration
- **WHEN** the person selects, saves, overwrites, duplicates, renames, deletes, reorders or resets a Desktop, Browser or Headset Run preset through its menu
- **THEN** the checked declaration determines the menu's platform list, selected-versus-Custom comparison, copied values and reset defaults
- **AND** existing routes, captured revisions, record formats, refusal wording and choice timing remain unchanged, deletion keeps current values as Custom, and other platforms' records keep their positions during reorder

#### Scenario: Page values and preset application use the checked owner
- **WHEN** Run, its dialog, Build or Export reads current values, applies a preset or resets Desktop, Browser or Headset values
- **THEN** the checked owner's model determines snapshots, application patches, selected-versus-Custom state and defaults
- **AND** another owner's preset is refused with existing wording, unavailable Hands stays saved but excluded from current offered values, Dev server stays outside presets, and supplied surface facts retain their meaning

#### Scenario: Preference identity and fallback remain compatible
- **WHEN** the page resolves a selected-preset key or a Run preference with current, legacy or absent saved values
- **THEN** selected-preset suffixes and preference keys remain exact, current values take precedence over legacy aliases, and legacy preference copying keeps main's existing timing
- **AND** missing Fullscreen preferences fall back to run defaults and the manifest as before, while explicit false wins and ordinary default resolution does not rewrite user state

#### Scenario: Page summary consumes declared observations
- **WHEN** Desktop, Browser or Headset Run values are summarized
- **THEN** the checked owner's effective values and declaration determine chip text, order and visibility without per-platform chip lists
- **AND** true visible switches emit their label, false visible switches emit their declared off label or nothing, hidden switches and empty choices emit nothing, selected choice labels remain exact, and Dev server never emits a chip

#### Scenario: Summary and field availability remain consumer-specific
- **WHEN** a saved display is unavailable, providers are loading or unavailable Hands is retained in the manifest
- **THEN** main's per-consumer wording remains unchanged, including unavailable field suffixes and cached provider names or existing raw-ID and monitor fallbacks in chips
- **AND** unavailable Hands remains excluded from chips, while a disabled external display with Fullscreen saved off still contributes Fullscreen to chips without changing its saved-false field

#### Scenario: Auto cursor preview does not depend on preset record shape
- **WHEN** a declared host platform uses owner-qualified parameter records and the cursor style is Auto
- **THEN** the preview follows the model-resolved backend display and 2D state, showing the system pointer except for a 3D external display's arrow
- **AND** an absent legacy record field does not force the arrow

#### Scenario: Wrong-owner refusal precedes preference effects
- **WHEN** a preset for another platform is applied while only legacy Run preference keys exist
- **THEN** application refuses with "Choose a Run preset for the selected platform" before copying preferences or writing any manifest or settings
- **AND** the refusal causes no render or reload effects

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

Existing presets, Custom values and selected-preset preferences SHALL load unchanged, with declared defaults resolved in memory and no writes at read time. Legacy built-in record shapes SHALL keep main's admission and refusal messages. Undeclared plugins SHALL keep target-derived behavior. Unavailable plugin records SHALL be preserved. Revision, locking, atomic-write and admission checks SHALL remain effective.

#### Scenario: Existing Desktop, Browser and Headset records
- **WHEN** a prior preset store, manifest and browser preferences are opened
- **THEN** their files and keys are unchanged, every record main accepted still loads, and omitted default values compare equal to explicit defaults

#### Scenario: No Run declaration
- **WHEN** a legacy host or web platform plugin declares no Run parameters or capabilities
- **THEN** it keeps the same target-derived Run behavior and capabilities without a plugin source change

#### Scenario: Unavailable owner
- **WHEN** a preset belongs to a plugin whose declaration is unavailable
- **THEN** it is retained and cannot apply unchecked settings, while available platform presets remain usable

#### Scenario: Concurrent write
- **WHEN** a preset mutation supplies a stale revision or collides with an owned lock
- **THEN** it is refused without replacing existing state

### Requirement: Models reproduce main's per-platform behavior

The headless models SHALL reproduce main's Desktop, Browser and Headset field order, option order, defaults, locks, tooltips, chips, preset payloads, Custom comparison and tab visibility, as pinned by independent baseline cases. Where main gives different answers in different consumers, each consumer's model answer SHALL match main's for that consumer.

#### Scenario: Before and after per-platform cases
- **WHEN** baseline cases taken from main are replayed against the headless models
- **THEN** fields, preset values, payloads, Custom transitions, chips and feature tabs match, without adding Run fields or changing Headset packaging policy

#### Scenario: A disabled external display provider
- **WHEN** a saved external display's provider is disabled and Fullscreen is saved off
- **THEN** the Fullscreen field shows the saved value as main's switch does, while chips and Custom comparison count the display as fullscreen as main's current values do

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

Publishing or updating an app for its selected Headset Build slot SHALL stamp the effective saved Run preset or checked Custom values and the app's resolved LEFT/RIGHT controller mappings into the actual published page. Switching to Publish SHALL NOT substitute another platform's input settings. Realistic controller models SHALL include their required same-origin assets.

#### Scenario: Custom values survive the Publish platform switch
- **WHEN** the person chooses Hands, Controllers, Controller models and Hand ray in Headset Build and publishes after switching to Publish
- **THEN** the published page declares those exact normalized values even though the app's current Run platform is not Headset
- **AND** opening that page applies them at runtime without fetching panel settings

#### Scenario: Selected saved Run preset
- **WHEN** a Headset Run preset is selected for Build and the app is published or updated
- **THEN** the server resolves that preset through its checked platform declaration and stamps its effective values, not the current non-Headset platform's values
- **AND** declaration-owned preset equivalence matches the Run menu, including omitted versus explicit defaults, without changing its lifecycle, record format or other platforms' behavior

#### Scenario: Missing or unavailable preset
- **WHEN** a selected Headset Run preset has disappeared or its declaration is unavailable
- **THEN** a missing preset uses the supplied checked Custom snapshot with a notice, or is refused when none is supplied, and an unavailable declaration cannot apply unchecked settings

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

Adding an admitted switch or dropdown to a platform's public Run declaration SHALL automatically extend its fields, Run adjustment dialog, persistence, restore, Custom comparison, defaults and summary chips. Conditions, labels and order SHALL come from the declaration, without parameter-specific consumer changes. Existing platform behavior and wording SHALL remain unchanged.

#### Scenario: New conditional controls
- **WHEN** a discovered public packager declares a new switch and a dropdown whose visibility depends on that switch
- **THEN** Run and its adjustment dialog use the declared labels, options, defaults, order and visibility condition
- **AND** a visible true switch emits its label, a false switch without a declared off label or a hidden switch emits nothing, and a visible dropdown emits its selected value label

#### Scenario: Shared Save preset dialog stays unchanged
- **WHEN** the person saves the current declared Run values as a new preset
- **THEN** the unchanged Save preset dialog keeps its title, Save to and Name fields, and disabled Save until a nonblank name is entered
- **AND** parameter fields remain on Run and in the Run adjustment dialog, not inside Save preset

#### Scenario: Real preset persistence and restore
- **WHEN** the person saves both parameters with non-default values, reloads the page, changes either value and reapplies the saved preset
- **THEN** the preset survives workspace storage and reload, each edit makes the selection Custom, and applying restores both values and their chips in the checked owner's namespace
- **AND** reset uses declared defaults without affecting another platform's settings

#### Scenario: Missing display cache entry has no inherited label
- **WHEN** a saved display has a prototype-property name, no installed provider and no own cached name
- **THEN** its chip uses the saved raw display ID rather than an inherited property
- **AND** an own cached provider name still supplies the existing loading fallback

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
