# hand-recorder Specification

## Purpose

Provides a private local hand-recording library and standard settings through an embedded plugin, with compact unavailable-capability controls in the existing panel header and console.

## Requirements

### Requirement: Embedded recorder ownership

The recorder SHALL be a core-owned embedded plugin owning library UI, codecs, bounded storage/recovery and capture lifecycle. It SHALL reach core only through published plugin contracts. Core SHALL supply neutral target/source/activity hosting, not recorder codecs or library services. This slice SHALL NOT implement playback or start acquisition.

#### Scenario: Plugin not selected or disabled
- **WHEN** the recorder plugin is unavailable or disabled
- **THEN** its contributions are absent, acquisition continues unchanged and existing recordings remain untouched

#### Scenario: Foundation installed without source integration
- **WHEN** the multi-track storage foundation is present but no compatible capture capability is available
- **THEN** Record remains unavailable and storage helpers alone cannot start acquisition or inject input

### Requirement: Honest staged recording controls

Record SHALL sit immediately after Pause, red only for a running target with at least one enabled Mouse or Hands kind and compatible available sources for every enabled non-deferred kind, otherwise grey. Keyboard/text SHALL remain deferred and excluded, not recorded. During capture it SHALL be pressed with plain red Recording; finalization SHALL show plain Saving. Tooltip SHALL remain Record. Eligibility SHALL NOT start a provider or rely on running flags alone.

#### Scenario: Existing live target without capture support
- **WHEN** a managed app or Hands session runs but no compatible recording backend is available
- **THEN** Record remains unavailable with bounded internal guidance and no recording or synthetic source starts

#### Scenario: Unsupported enabled app input
- **WHEN** an app has fresh hands but also enables a non-deferred input kind without compatible capture support
- **THEN** Record is unavailable rather than recording only the hand subset

#### Scenario: Deferred keyboard alongside Mouse
- **WHEN** a capture-ready Mouse app also enables keyboard and delivers physical keys, text or composition records
- **THEN** only enabled Mouse and Hands tracks are captured, keyboard/text is dropped before persistence and a keyboard-only app remains unavailable

### Requirement: Standard duration configuration

The recorder SHALL expose Max clip duration (seconds) through normal plugin Settings, default 120 with integer bounds 5–600 and step 1. Configuration SHALL use existing revision-safe persistence and busy rules, not a custom settings page or hand preset field. A fractional effective value SHALL report guidance rather than become a usable limit.

#### Scenario: Explicit settings save
- **WHEN** the person saves a valid duration with the current configuration revision
- **THEN** subsequent reads return that value and stale saves cannot overwrite a newer revision

#### Scenario: Invalid effective duration
- **WHEN** the recorder receives a fractional effective duration
- **THEN** it refuses that value with integer-range guidance rather than silently clamping it

### Requirement: Readable raw format validation

The plugin SHALL retain readable v2 hand JSON validation and add typed v3 container validation. Hand data SHALL preserve panel-metre provider-published coordinates, source/session/epoch, original clocks, native signals/confidences and capabilities without playback-setting authority. Observation sequence SHALL remain distinct from frame sequence. Storage support alone SHALL NOT claim production capture exists.

#### Scenario: Precision and empty publications
- **WHEN** validation and serialization process native fields, repeated poses or zero-hand publications
- **THEN** finite numeric values including signed zero and original evidence round-trip without invented gestures or discarded observations

#### Scenario: Invalid raw document
- **WHEN** a document contains unsupported provenance, malformed/nonfinite frame values or out-of-order observations
- **THEN** validation refuses it rather than relabelling it as valid raw data

#### Scenario: Multiple input kinds
- **WHEN** a v3 clip carries separate hand, mouse and keyboard tracks
- **THEN** the hand payload retains its v2 codec and all tracks share the validated active timeline without changing old v2 files

### Requirement: Resolved-home bounded library

The library SHALL use only the server-resolved integration home's recordings directory. Raw UUID JSON SHALL remain immutable while separate metadata owns name and In/Out. Inventory SHALL read bounded metadata, not all raw clips, and SHALL NOT create, promote, migrate or delete files merely through discovery. Project and model-runtime roots SHALL NOT relocate the library.

#### Scenario: Separate project and runtime roots
- **WHEN** the panel uses an isolated integration home and different project or model-runtime directories
- **THEN** library operations affect only the integration home's recordings child without copy-back

#### Scenario: Passive discovery
- **WHEN** the person opens Recordings or Settings before any explicit mutation
- **THEN** no recording directory, config file, device or take is created by that discovery

#### Scenario: Partial files present
- **WHEN** incomplete or deleting artifacts exist in recording storage
- **THEN** discovery does not claim them as completed recordings or silently delete/promote them

### Requirement: Contained revisioned library operations

Library read/rename/range/delete operations SHALL require authenticated same-origin access, UUID-only identities, contained ordinary paths, single-linked regular files, bounded input and metadata revisions. Stale or invalid operations SHALL leave recordings and unrelated data unchanged. A file actively in use SHALL be protected against mutation until its operation ends.

#### Scenario: Malformed path, linked file or stale revision
- **WHEN** an operation supplies an arbitrary path, linked storage, invalid ID or stale revision
- **THEN** it is refused without modifying recordings or unrelated data

#### Scenario: Independent clients edit one item
- **WHEN** another client changes metadata after the first client's read
- **THEN** the first client's stale edit conflicts instead of silently overwriting the newer value

### Requirement: Flat single-selection Recordings console

Recordings SHALL open the existing console from a reorderable status-bar tab beside Jobs, Logs and Debug. Its idle empty state SHALL be exactly No recordings yet. Each take SHALL be one line in the Builds list's title style: an inline-editable name, then its time range and any validated kind summary, joined by dots in regular mono text. Selection SHALL be singular, with no row disclosure, extra detail component, status chips or track chooser; a take's only buttons SHALL be Rename and Delete.

#### Scenario: Modified or keyboard selection
- **WHEN** the person selects another recording with modifiers or the keyboard
- **THEN** only that item is selected and becomes the single transport target

#### Scenario: Empty library
- **WHEN** no saved recordings exist and no capture/finalization is active
- **THEN** the drawer body shows only the standard centered plain No recordings yet. note, with no transport controls

#### Scenario: Mouse and Hands presence
- **WHEN** a new saved clip has validated Mouse or Hands summary metadata
- **THEN** the take's line shows its kinds after its range without adding components or changing selection or transport behavior

#### Scenario: Long name in a narrow drawer
- **WHEN** a take's line is wider than the drawer
- **THEN** the name shortens with an ellipsis while the range, kinds and buttons stay whole on the same line

### Requirement: Existing inline rename behavior

Recording names SHALL use the actual shared Apps name editor: selected text, internal apply/cancel controls, Enter/apply commit, Escape cancel and focus-leaving commit. A take's Rename button or its context menu's Rename SHALL open the editor in the name's place on the same line, at a typical name's width, keeping the row's height. Names SHALL be trimmed and limited to 100 characters; blank input SHALL keep the existing name. Rename SHALL preserve raw identity and unrelated metadata.

#### Scenario: Cancel or blank rename
- **WHEN** the person cancels with Escape or submits a blank name
- **THEN** the existing display name and raw clip remain unchanged

#### Scenario: Rename loses focus
- **WHEN** a nonempty changed name leaves the editor by ordinary focus movement
- **THEN** the revision-safe name change commits once, while clicking cancel cancels instead

#### Scenario: Rename on the take's line
- **WHEN** the person presses a take's Rename button
- **THEN** the editor replaces the name on that line, the range and kinds stay after it and the row keeps its height

### Requirement: Named per-take deletion

Each take's Delete button SHALL have tooltip Delete and an accessible name identifying that take, and SHALL target only that take after standard confirmation with title Delete recording?, its name as muted description and Cancel / Delete. It SHALL be unavailable while a capture, playback, pending change or unsaved edit could reach that take. Cancel SHALL preserve it. Confirmation SHALL recheck identity/revision and refuse an actively used file; other recordings SHALL remain unchanged.

#### Scenario: Confirm one deletion
- **WHEN** the person confirms a take's Delete
- **THEN** only that recording and its metadata are removed without selecting it first, and its selection clears if it was selected

#### Scenario: Selection or revision changes
- **WHEN** selection, playback or metadata changes while confirmation is open
- **THEN** the operation deletes only the take it named or nothing, and cannot silently overwrite newer state

### Requirement: One fixed range transport

A nonempty library or active capture SHALL have one transport in the drawer header after the Recordings title, keeping the header as tall as other console tabs' headers. Play and Stop SHALL be icon buttons in the run-control style with tooltips Play and Stop. Idle position/In/Out/time SHALL retain non-destructive ordered range edits. Capture SHALL instead show a red head and current/max with no In/Out or seeking. Only the list SHALL scroll.

#### Scenario: Range changes
- **WHEN** the person adjusts In or Out to a valid ordered idle range
- **THEN** it persists without rewriting raw samples

#### Scenario: Long list scrolls
- **WHEN** list content exceeds the resized drawer height
- **THEN** toolbar and transport remain visible while only the body scrolls

#### Scenario: Capture into an empty library
- **WHEN** a real take is recording or saving with no saved entries
- **THEN** the same live transport is visible without adding a player or changing the viewport

#### Scenario: Narrow drawer header
- **WHEN** the drawer is narrow
- **THEN** the position slider shrinks so the transport stops short of the header's own actions

### Requirement: Honest staged playback availability

Play and Stop SHALL remain unavailable in this delivery without a substitute visible explanation beyond their Play and Stop tooltips. Hands playback and managed-app playback SHALL be separate changes. No separate player, viewport changes, layer chooser, automatic hardware acquisition or recorded-profile application SHALL stand in for missing current-target recorded input.

#### Scenario: Selected saved item
- **WHEN** a clip is selected but no recorded-input adapter exists
- **THEN** range editing works but Play cannot claim to feed a target or show Playing

### Requirement: Local privacy and retained compatibility

Motion recordings SHALL remain local user data, never automatically uploaded, copied into packages/source exports or placed in product sources. Existing raw, pose and media readers/files SHALL remain intact without automatic conversion or migration. The retained v1 recorder's frozen-profile replay SHALL not become a new current-target playback implementation.

#### Scenario: Existing legacy library or packaged app
- **WHEN** the plugin is installed or an app is built/exported
- **THEN** existing files stay unchanged and private motion data is not included in output

### Requirement: Owned hands capture and active-time finalization

The plugin SHALL observe existing raw hand publications into the v3 writer under one shared home capture/playback reservation. It SHALL pin duration/settings and source epochs, exclude target-paused time and enforce Max independently of frames/visibility/input. Manual stop, max and target stop SHALL join exactly one save without confirmation. Unknown/lost input SHALL remain explicitly incomplete or recoverable.

#### Scenario: Maximum without incoming input
- **WHEN** a recording reaches its pinned active-time maximum while input is quiet and UI hidden
- **THEN** backend deadline finalizes once and no samples beyond the fence enter the clip

#### Scenario: Competing stop causes
- **WHEN** target stop, manual Record re-press and max race
- **THEN** one take UUID and one metadata entry result, with no second acquisition or duplicate save

#### Scenario: Drawer closed or owner retired
- **WHEN** the drawer closes or the extension owner retires
- **THEN** drawer closure alone preserves capture, while owner retirement fences admission and performs bounded cleanup without releasing activity before writer cleanup

### Requirement: Saved selection and stable Input recorder identity

Successful finalization SHALL select the newly committed clip once and restore ordinary range controls without auto-Play. User-facing title/notifications SHALL say Recorder; technical hand-recorder folder/id/config and existing settings/library SHALL remain unchanged.

#### Scenario: Save succeeds
- **WHEN** the take's raw file and sidecar are committed
- **THEN** its row appears selected, with full initial range and no new row details or controls

#### Scenario: Existing duration setting
- **WHEN** this delivery is installed over an existing enabled recorder
- **THEN** its enablement, configured duration and recorded files retain their identity without migration

### Requirement: Delivered-input privacy documentation

Recorder documentation SHALL retain the warning that clips may contain what was typed and distinguish source observation from recording. The observation seam SHALL carry delivered typing without field classification or filtering, but this capture scope SHALL persist only Mouse and Hands. Existing clips/settings SHALL remain unchanged.

#### Scenario: Seam available without clip integration
- **WHEN** the Desktop delivered-input producer is installed but its matching capture adapter is absent
- **THEN** documentation reports that distinction and Record does not silently start recording digital tracks

#### Scenario: Diagnostics and shipping
- **WHEN** the producer reports a fault or an app is packaged/exported
- **THEN** no typed payload or transient observation buffer enters routine logs or shipped output, and fixtures contain synthetic text only

### Requirement: Capture-ready Desktop mouse tracks

The recorder SHALL capture enabled Mouse from an already-running managed Desktop app through its capture-ready delivered source, alongside independently provided enabled Hands, under one activity reservation and active clock. Mouse SHALL occupy a separate bounded v3 track retaining source identity, original sequence/timing, absolute surface mapping, buttons, wheel and lifecycle boundaries. No system-wide or panel input SHALL be captured.

#### Scenario: Quiet mouse and mixed source
- **WHEN** a capture-ready app enables Mouse and Hands with independently eligible sources, or Mouse stays idle
- **THEN** one take freezes both enabled track descriptors, stores their events independently in deterministic global order and preserves quiet active time without fabricated input

#### Scenario: Hands module isolation
- **WHEN** standalone Hands is recorded while panel, drawer or camera controls receive mouse input
- **THEN** only its existing raw hand track is recorded

#### Scenario: Cancel and capture loss
- **WHEN** the source publishes focus loss, cancel or capture-loss evidence
- **THEN** the Mouse track preserves that boundary without fabricating a click, release or application Pause

### Requirement: Mouse applied-control fences and verified prefixes

Mouse capture SHALL exclude paused time and both control-uncertain intervals without backfill. Applied sequence frontiers SHALL be exclusive. Max SHALL use active time independently of input traffic. Bounded checkpoints, finalization and recovery SHALL retain only verified prefixes; source faults, gaps, overflow or retirement SHALL end the frozen take honestly and all stop causes SHALL join one save.

#### Scenario: Both uncertain edges and frontier equality
- **WHEN** Pause or Resume intent precedes its applied record, including events exactly at an exclusive frontier or overlapping it within clock uncertainty
- **THEN** uncertain events and time are excluded, confirmation never backfills them and an unconfirmable edge ends with explicit incomplete integrity

#### Scenario: Long Pause and idle maximum
- **WHEN** a take pauses for sixty wall seconds, resumes and later reaches Max while mouse input is idle
- **THEN** paused and uncertain time contributes nothing to Max and one backend save ends at the active-time fence

#### Scenario: Crash or source failure
- **WHEN** capture crashes after a checkpoint or the source retires, faults or exceeds bounds
- **THEN** explicit recovery or finalization publishes only a verified usable incomplete prefix, preserving honest known or unknown state and releasing activity only after verified cleanup

### Requirement: Replay-representable captured mouse evidence

Captured Mouse tracks SHALL pass the sole reader and existing mouse normalizer/scheduler preflight for a mouse-only target. Initial and periodic checkpoints SHALL describe verified state or explicit unknown, never invent neutral state. An event not representable by current mouse replay SHALL terminate capture at its verified prefix with a classified reason, never be rounded, silently dropped or advertised as replayable.

#### Scenario: Representable wheel and pointer
- **WHEN** pointer 1 produces absolute moves, consistent button transitions and pixel wheel input, including fractional wheel without CapsLock
- **THEN** the captured track passes mouse replay preflight without changing coordinates, wheel precision or modifiers

#### Scenario: Replay refusal at capture admission
- **WHEN** input has a non-1 pointer, unsupported wheel unit or Z, inconsistent button state, or CapsLock with back/forward state or fractional wheel
- **THEN** capture ends explicitly before that event and any published prefix remains accepted by the existing replay preflight

#### Scenario: Projection is not mixed replay
- **WHEN** a captured Mouse and Hands clip is preflighted against a mouse-only fixture target
- **THEN** Mouse is admitted and Hands is reported unsupported without claiming managed Hands or mixed-kind playback

### Requirement: Complete standalone Hands takes at verified stop boundaries

A standalone Hands take SHALL save as complete after a normal Save or Max when the recorder verifies and drains its native publication frontier without input loss. It SHALL preserve the existing active-time and input bounds. Missing or invalid frontier evidence SHALL NOT be treated as a complete take.

#### Scenario: Save while valid publications are still in flight
- **WHEN** the person saves a standalone Hands take or it reaches Max with in-range raw publications still in flight
- **THEN** the saved file includes eligible observations through the verified boundary and reports complete without stopping or resetting Hands

#### Scenario: Observer loses the boundary
- **WHEN** the native drain is unsupported, fails or contains lost input
- **THEN** any usable saved prefix retains explicit incomplete integrity and no missing input is fabricated

### Requirement: Capture-created raw Hands takes use current processing

The recorder SHALL accept verified raw provider publications produced by its own Hands capture adapter, including earlier clips, through the ordinary Hands replay route. It SHALL apply the current layer chain once, without loading captured settings or treating processed output as raw input.

#### Scenario: Playback with active skeleton layers
- **WHEN** the person plays a verified capture-created Hands take while Smoothing or another skeleton layer is enabled
- **THEN** playback feeds raw observations through the current layer order without changing the preset or reopening acquisition

#### Scenario: Processed evidence presented as replay input
- **WHEN** a supported hand track reports a non-raw stage or an unrecognized fidelity
- **THEN** playback refuses it rather than processing it as captured raw input

### Requirement: Distinct position, trim and name interactions

The Recordings header transport SHALL use the standard slider thumb for position and vertical In and Out handles centered across the same track line, with labels centered above them. The two marks SHALL identify the playable span without horizontal arms or a separate range bar. Position and trim SHALL remain independently operable at coincident positions. Hovering or focusing a take SHALL only reveal its Rename and Delete buttons, as on a Builds row, leaving the row's look unchanged.

#### Scenario: Seek or trim at the same position
- **WHEN** the playhead coincides with In or Out and the person operates one control using the pointer or keyboard
- **THEN** seeking changes position without editing the saved range, and trimming changes the selected boundary without activating another control

#### Scenario: Take hover and explicit rename
- **WHEN** the person hovers over a take, then uses its Rename button
- **THEN** hover shows the Rename and Delete buttons without changing the row's background or text, an edit-field treatment or a name tooltip, and only Rename opens the shared name editor

### Requirement: New recordings live in the user profile folder

New photos and Hands takes SHALL be written under the user profile's `.xrbuild/recordings/photo` and `.xrbuild/recordings/hands`, whether or not the workspace has its own `.xrbuild`. Existing workspace `screenshots` and `recordings` content SHALL stay where it is and still be listed.

#### Scenario: Workspace with its own data folder
- **WHEN** a photo is taken in a workspace that holds a `screenshots` folder
- **THEN** the new photo is written to the user folder and the older photos are still listed, unmoved

### Requirement: One Recordings drawer

The Recordings drawer SHALL list photos and Hands takes newest first with platform and format filters, show each take's recording platform, and open a take without sending it to a running app. Replay SHALL happen only through "Replay in running app".

#### Scenario: Open a take
- **WHEN** a person opens a Hands tile
- **THEN** its skeleton plays locally and no running app receives input

### Requirement: Headset photos show two real eyes

A headset photo SHALL be a side-by-side still, left eye then right eye, drawn from the two views of one XR frame, labelled App scene only. When the app cannot give two distinct eye views, the photo SHALL be the single system photo, labelled Mono with the case, and SHALL NOT be marked Stereo.

#### Scenario: Stereo headset photo
- **WHEN** a person takes a photo of a running headset app
- **THEN** the Recordings drawer lists a stereo headset photo whose viewer offers Left, Right and Compare and says App scene only

#### Scenario: One view for both eyes
- **WHEN** the headset gives the same view for both eyes
- **THEN** the photo is the single system photo, labelled Mono with the same-view case, and carries no Stereo mark

#### Scenario: The app cannot give two eyes
- **WHEN** the app is old, not in a session, paused, on a lost link or too slow, or its two views are less than 20 mm apart
- **THEN** the photo is still taken as the single system photo, and its tile and viewer say which case it was

### Requirement: WebXR Hands on Browser and Headset runs

The Recorder SHALL offer Hands for a running Browser or Headset app only while its own page reports an active WebXR session with Hands enabled and a current, verified joint stream with a clock known within 50 ms. It SHALL refuse otherwise with the reason and SHALL NOT acquire a device. Offering Hands SHALL NOT depend on whether the run also takes Mouse, and a take of only Hands SHALL record only Hands.

#### Scenario: Eligible run
- **WHEN** a Headset run reports fresh joints from an active session
- **THEN** Hands can be armed and the take is stamped Headset

#### Scenario: Refused run
- **WHEN** Hands is off for the run, the session has ended, the page has gone quiet or no joint has been verified
- **THEN** the Recorder names that reason and starts no take

### Requirement: Honest WebXR hand takes

A WebXR hand take SHALL be a `webxr-hands` track in the page's clock that keeps each joint's validity, the reference frame epoch and every gap, and SHALL NOT carry confidence, gestures or a native raw label. A gap, a run that ends, Hands turned off or a silent page SHALL end the take as partial.

#### Scenario: Missing joint
- **WHEN** a joint has no pose in a frame
- **THEN** the take stores it as invalid without a position

#### Scenario: Run ends during a take
- **WHEN** the run stops while recording
- **THEN** what arrived is saved as a partial take with the reason

### Requirement: WebXR hand takes play in the viewer only

A WebXR hand take SHALL play its skeleton in the Recordings viewer. Replay into a running app SHALL be unavailable for it, showing why, until a target proves it accepts such input.

#### Scenario: Open a Headset take
- **WHEN** the person opens a Headset Hands take
- **THEN** the skeleton plays locally and Replay in running app is disabled with its reason
