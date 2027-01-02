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

Record SHALL sit immediately after Pause, red only for a running target with at least one enabled Mouse or Hands kind and compatible sources for every enabled non-deferred kind, otherwise grey. Keyboard/text SHALL remain deferred and excluded. During capture it SHALL be pressed and the status SHALL show only a red counter (00:46); finalization SHALL show red Saving. Tooltip SHALL remain Record. Eligibility SHALL NOT start a provider or rely on running flags alone.

#### Scenario: Existing live target without capture support
- **WHEN** a managed app or Hands session runs but no compatible recording backend is available
- **THEN** Record remains unavailable with bounded internal guidance and no recording or synthetic source starts

#### Scenario: Unsupported enabled app input
- **WHEN** an app has fresh hands but also enables a non-deferred input kind without compatible capture support
- **THEN** Record is unavailable rather than recording only the hand subset

#### Scenario: Deferred keyboard alongside Mouse
- **WHEN** a capture-ready Mouse app also enables keyboard and delivers physical keys, text or composition records
- **THEN** only enabled Mouse and Hands tracks are captured, keyboard/text is dropped before persistence and a keyboard-only app remains unavailable

#### Scenario: Counting a take
- **WHEN** a Hands take records
- **THEN** the run status shows only the elapsed time in the recording red as 00:00 in equal-width digits, or 1:00:00 from an hour on, screen readers and the status tooltip read Recording with that time, and no header button moves

#### Scenario: Saving a take or a photo
- **WHEN** a take stops and is being saved, or a photo is being saved
- **THEN** the run status shows Saving in the same red, and the run's own status returns once it is saved

#### Scenario: The time stops with the take
- **WHEN** a take ends or its target's Pause is acknowledged
- **THEN** the counter stops at the take's last reading instead of counting on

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

The Recordings drawer SHALL list photos, videos and Hands takes newest first with platform and format filters, show each take's recording platform, and open a take without sending it to a running app. Nothing in the panel SHALL send a take into a running app; replay SHALL start only through the Recorder's own requests.

#### Scenario: Open a take
- **WHEN** a person opens a Hands tile
- **THEN** its skeleton plays locally and no running app receives input

### Requirement: Headset photos show what the wearer sees

While the wearer sees the app alone (VR), a headset photo SHALL be a side-by-side still, left eye then right eye, drawn from the two views of one XR frame, labelled App scene only. While the room shows behind the app (MR), it SHALL be the Quest's own single photo, which holds the room, with no Stereo mark and no fallback wording. When the app cannot give two distinct eye views in VR, the photo SHALL be the single system photo, labelled Mono with the case.

#### Scenario: Stereo headset photo
- **WHEN** a person takes a photo of a running headset app that shows VR
- **THEN** the Recordings drawer lists a stereo headset photo whose tile hint says App scene only and whose viewer offers Left, Right and Compare

#### Scenario: MR headset photo
- **WHEN** a person takes a photo while the headset app shows MR, with the room behind it
- **THEN** the photo is the Quest's own picture with the room, listed as one MR photo without a Stereo mark, eye switch or Mono case

#### Scenario: VR inside a passthrough session
- **WHEN** the app's output is switched to VR inside a passthrough session, or the app runs on a browser without passthrough
- **THEN** the photo is the stereo still of two app-drawn eyes

#### Scenario: The Quest's own photo fails in MR
- **WHEN** the Quest does not save its picture while the app shows MR
- **THEN** the person reads why in the photo's error notice and no photo is saved

#### Scenario: One view for both eyes
- **WHEN** the headset gives the same view for both eyes
- **THEN** the photo is the single system photo, labelled Mono with the same-view case, and carries no Stereo mark

#### Scenario: The app cannot give two eyes
- **WHEN** the app is old, not in a session, paused, on a lost link or too slow, or its two views are less than 20 mm apart
- **THEN** the photo is still taken as the single system photo, and its tile hint says which case it was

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

A WebXR hand take SHALL play its skeleton in the Recordings viewer, and the panel SHALL NOT replay it into a running app.

#### Scenario: Open a Headset take
- **WHEN** the person opens a Headset Hands take
- **THEN** the skeleton plays locally and the viewer offers no way to send it to a running app

### Requirement: Native photos keep both eyes when the view is 3D

A Desktop or Station photo SHALL be saved side by side, left eye then right eye, exactly when the display host reports that its view was 3D when the photo was taken, and SHALL then open on one eye with Left, Right and Compare. Photos saved before as a single picture SHALL stay as they are.

#### Scenario: Desktop run in 3D
- **WHEN** a person takes a photo of a Desktop run whose display host reports a 3D view
- **THEN** the photo is saved side by side and its viewer offers Left, Right and Compare

#### Scenario: Desktop run in 2D
- **WHEN** a person takes a photo of a Desktop run whose display host reports a 2D view
- **THEN** the photo is saved as a single picture with no eye switch

### Requirement: The viewer's menu opens above the viewer

The full-screen viewer's More options menu SHALL open above the viewer on the press or key that opens it, and Escape SHALL close the menu first and the viewer only on a second press.

#### Scenario: Open and close the menu
- **WHEN** a person presses More options in the viewer and then presses Escape twice
- **THEN** the menu shows above the viewer, the first Escape closes only the menu and the second closes the viewer

### Requirement: The viewer steps between recordings with arrows

The full-screen viewer SHALL show Previous and Next arrow buttons beside its n of m count in the bar over the recording, never over a stereo photo's compare handle or a take's timeline. They and the Left and Right keys SHALL step through the recordings the drawer shows, photos and Hands takes alike. At the first recording Previous SHALL be off, at the last Next SHALL be off, and the keys SHALL stay where they are.

#### Scenario: Step from a photo to a Hands take
- **WHEN** a person opens the newest photo and presses Next
- **THEN** the viewer shows the next recording, a Hands take, with the count 2 of 3 and focus on the viewer, so Left and Right keep stepping

#### Scenario: Step with the keyboard
- **WHEN** a person presses Enter on a focused Next
- **THEN** the next recording opens with focus on Next, or on Previous where Next is off

#### Scenario: Last recording
- **WHEN** a person reaches the last recording
- **THEN** Next is off and pressing Right keeps the last recording open

### Requirement: Copy image in the viewer

A photo's full-screen viewer SHALL show the panel's copy icon button just before More options. It SHALL copy the eye on screen as a PNG image at full resolution, the left eye in Compare, and SHALL then say Copied, or Copy failed in the error tone when the clipboard refuses, 6 px before the button on the header's row, or under the button only where the row has no room. A Hands take's viewer SHALL show no copy button.

#### Scenario: Copy the right eye
- **WHEN** a person shows a stereo photo's right eye and presses Copy image
- **THEN** the clipboard holds the right eye as a PNG at its full size and Copied shows just before the button on the header's row

#### Scenario: Copy at phone width
- **WHEN** a person copies a stereo photo at phone width, where the eye switch fills the header's row
- **THEN** Copied shows under the button and the header keeps its height

#### Scenario: The clipboard refuses
- **WHEN** the browser refuses clipboard access and a person presses Copy image
- **THEN** Copy failed shows before the button in the error tone

### Requirement: A one-line viewer header

The full-screen viewer's header SHALL be one row with the main header's height on every format at every width: the
recording's name and platform, a stereo photo's eye switch and the actions, with no line under them. A photo's one-eye
reason or App scene only SHALL stay in its card's tooltip in the drawer. The viewer's accessible name SHALL say the
recording's name and kind.

#### Scenario: Any recording at any width
- **WHEN** a person opens a Hands take, a stereo photo or a one-eye photo at a wide or a phone window
- **THEN** the header is one row of the main header's height with the name and platform, and nothing under it

#### Scenario: Headset photo with one eye
- **WHEN** a person points at a one-eye headset photo's card
- **THEN** its tooltip says Mono and why

### Requirement: One viewer frame for every format

Every recording SHALL open in one viewer frame: the header, the recording edge to edge under it with no frame of its
own, and one bar floating over its lower edge with the arrows and the count, and for a take Play, Repeat, one timeline
and the time. The bar and the pointer SHALL leave after 2.5 seconds without input and return on any input, never while
a menu is open, the pointer is on the bar or keyboard focus is in it.

#### Scenario: A photo
- **WHEN** a person opens a photo
- **THEN** it fills the space under the header, and the bar over its lower edge holds only the arrows and the count

#### Scenario: No input
- **WHEN** no pointer move, press, wheel or key comes for 2.5 seconds with the pointer off the bar
- **THEN** the bar fades and the pointer hides over the recording until the next input

### Requirement: A take's timeline with In and Out handles

A Hands take's viewer SHALL show its position, In and Out on one timeline, In and Out as handles on the position's
track that a drag or their own keys move in 100 ms steps, at least 100 ms apart. Each move SHALL save through the take's
range request with the revision the last save returned. Play SHALL run from In to Out and, with Repeat off, stop at Out,
starting from In when the position is outside them. A take shorter than 10 seconds SHALL show its time in tenths.

#### Scenario: Trim with a drag
- **WHEN** a person drags In along the track
- **THEN** In moves in 100 ms steps and every save is accepted with the take's newest revision

#### Scenario: Play stops at Out
- **WHEN** Repeat is off and a person presses Space with the position before In
- **THEN** play starts at In and stops at Out, where the time reads Out

#### Scenario: Short take
- **WHEN** a 1 second take is halfway through
- **THEN** the time reads 0:00.5 / 0:01.0

### Requirement: Viewer keys and focus

The viewer SHALL take focus when it opens, and SHALL take it back after a pointer press on one of its controls, except
inside an open menu, and after a menu row runs. Left and Right SHALL step recordings unless a slider, the eye switch or
the Compare divider has focus, Space SHALL play or pause unless a button or tab has focus, and Escape SHALL close an
open menu first, then the viewer. Tab SHALL walk the header, the stage, the timeline, Play, Repeat and the arrows.

#### Scenario: Keys after a click
- **WHEN** a person presses the eye switch and then Left
- **THEN** the previous recording opens

#### Scenario: Tab order
- **WHEN** a person presses Tab in a playing Hands take's viewer
- **THEN** focus walks More actions, Close, Position, In, Out, Pause, Repeat, Previous and Next

### Requirement: Save opens the system's save dialog

The viewer's menu rows SHALL read Save…, or Save left eye… and Save right eye… for a stereo photo, and SHALL open the system's save dialog offering the name a download used. Where the browser has no save dialog, the row SHALL download the file under that name. Cancelling the dialog SHALL save nothing.

#### Scenario: Save the right eye
- **WHEN** a person chooses Save right eye… and accepts the dialog
- **THEN** the right eye is written as a PNG at full resolution under the offered name

#### Scenario: A browser without a save dialog
- **WHEN** a person chooses Save left eye… in a browser that has no save dialog
- **THEN** the left eye downloads under the same name

### Requirement: The Recordings drawer scrolls like Jobs and Logs

The Recordings drawer's tab panel SHALL be its only scroller, as for Jobs and Logs. Its scrollbar SHALL sit at the window's right edge with the page scrollbar's inset and size, never over a tile. The tiles SHALL start at the drawer title and end at the Hide chevron, and they SHALL scroll up to the toolbar line and down to the status bar, with the panel's padding above the first row and below the last.

#### Scenario: Many recordings
- **WHEN** the drawer holds more recordings than fit and a person scrolls it to the end
- **THEN** the scrollbar sits at the window edge beside the last column, and the last row shows whole with the padding under it

### Requirement: Each recording in the drawer is one card

Each recording in the Recordings drawer SHALL be one card in the app's list card style: its picture edge to edge under the card's border, then one row with its name, cut short with an ellipsis, and its platform in plain words at the row's end. Stereo and the kind icon SHALL share one dark backing in the top right corner, the kind icon in the corner. A photo whose file cannot be read SHALL say Cannot be shown and keep its kind icon.

#### Scenario: Stereo photo
- **WHEN** the drawer lists a Station stereo photo
- **THEN** its card shows the left eye edge to edge, Sample and Station in the row under it, and a top right backing with the Stereo mark and then the camera

#### Scenario: Photo that cannot be read
- **WHEN** a photo's file is damaged
- **THEN** its card says Cannot be shown and keeps its camera mark

### Requirement: The recording opened last stays selected

The recording whose viewer is open, and after the viewer closes the one opened last, SHALL have a selected sidebar app
row's edge colour, width, fill and corner radius until another recording opens, and a pointed card a sidebar row's
hover look, neither moving its picture in either theme. Stepping in the viewer SHALL move the selection. Keyboard focus
SHALL be the app's button ring outside the card.

#### Scenario: Close the viewer
- **WHEN** a person opens a photo, closes its viewer and points at its card
- **THEN** the card keeps the selected app row's look

#### Scenario: Step to another recording
- **WHEN** a person steps to the previous recording in the viewer and closes it
- **THEN** that recording's card is the one selected

### Requirement: A confirmed Delete takes the recording away at once

When a person confirms Delete for a photo or a Hands take in the Recordings drawer, its tile SHALL leave at once while
its files are removed behind it. A list refresh that still names it SHALL NOT draw it again. When the removal fails, the
tile SHALL come back in its place with a notice that names the recording and the reason. When its file is already gone,
the tile SHALL stay away with no notice. Quick deletions in a row SHALL each remove only their own recording.

#### Scenario: Slow removal
- **WHEN** a person confirms Delete for a photo and its files take longer to remove than a list refresh
- **THEN** its tile leaves at once and does not come back, and its files are then removed

#### Scenario: Removal refused
- **WHEN** the Recorder's library is held by another change and refuses a confirmed Delete of the take Wave
- **THEN** Wave's tile comes back between its neighbours with the notice Could not delete Wave: Recording library is busy; retry

#### Scenario: Folder removed while the panel runs
- **WHEN** the older workspace `recordings` folder is removed and a person deletes a tile still drawn from it
- **THEN** that tile and the folder's other tiles leave by the next refresh with no notice

### Requirement: Hands takes delete with their listed revision

Delete for a Hands take SHALL name the revision the drawer last listed for it, including one a range save in the viewer
just returned, so a take in the user folder or in the older workspace `recordings` folder is removed on the first
confirmation without a reload. The Recorder SHALL still refuse a change that names an older revision.

#### Scenario: Older take without a platform
- **WHEN** a person deletes an Untitled take kept in the workspace `recordings` folder from before platforms were recorded
- **THEN** it is removed on the first confirmation and no notice shows

### Requirement: Show in folder for every recording

Each tile's right-click menu SHALL offer Show in folder above Delete for photos and Hands takes. For a take it SHALL open
the folder that holds the take's file, with the file selected, through the panel's one open-folder route; only a take
the Recorder lists SHALL be opened.

#### Scenario: Older take
- **WHEN** a person chooses Show in folder on an older take kept in the workspace `recordings` folder
- **THEN** that folder opens with the take's file selected

### Requirement: Delete in the viewer

The viewer's More actions menu SHALL end with Delete in the danger tone, which opens the same confirmation above the
viewer; Cancel SHALL leave the viewer as it was. After Delete the viewer SHALL show the next recording, or the previous
one when it was the last, and close when none is left. The Hands viewer SHALL have the menu with Show in folder and
Delete. While the menu is open, no tooltip of the header's other buttons SHALL show over it.

#### Scenario: Delete the last of two
- **WHEN** a person deletes the second of two photos from its viewer
- **THEN** the viewer shows the first photo with 1 of 1

#### Scenario: Cancel
- **WHEN** a person chooses Delete in the viewer and then Cancel
- **THEN** the viewer still shows the same recording with focus, and nothing is removed

### Requirement: Compare's divider drags like a resize handle

A stereo photo's Compare divider SHALL be a focusable separator with the sidebar's two-way resize cursor and its resize
handle's hover and pressed looks. A person SHALL drag it by its line or its handle with the mouse or by touch through a
grab area wider than the line, and the drag SHALL follow the pointer off the line without panning or changing the
photo. With the divider focused, the arrow keys, Home and End SHALL move it.

#### Scenario: Drag the line
- **WHEN** a person presses on the line of a stereo photo in Compare and drags it to the right
- **THEN** the divider follows the pointer, the resize cursor shows throughout, and the photo stays where it was

#### Scenario: Keys
- **WHEN** a person focuses the divider and presses Home, then End
- **THEN** the divider moves to the left edge, then to the right edge

### Requirement: Compare shows each eye on its own side

Each side of the Compare divider SHALL show only its own eye, also on a photo with transparent pixels, and the line
SHALL pass behind the viewer's bar.

#### Scenario: Transparent photo
- **WHEN** a person compares a stereo photo whose pixels are partly transparent
- **THEN** the left of the divider shows only the left eye and the right of it only the right eye

#### Scenario: Line under the bar
- **WHEN** the divider crosses the bar over the photo's lower edge
- **THEN** the bar covers the line

### Requirement: A take opens playing and repeats

A Hands take SHALL open playing from In, also when reached with the viewer's arrows, without a request to the Recorder.
A Repeat toggle beside Play, on until a person turns it off and remembered across recordings and reloads, SHALL go on
from In when play reaches Out.

#### Scenario: Open a take
- **WHEN** a person opens a Hands take, or reaches one with Next
- **THEN** it plays from In with Repeat pressed, and no running app receives anything

#### Scenario: Repeat goes round
- **WHEN** Repeat is on and play reaches Out
- **THEN** play goes on from In

#### Scenario: Choice remembered
- **WHEN** a person turns Repeat off and reloads the panel
- **THEN** the next take opens with Repeat off

### Requirement: A card's tooltip is when its recording was made

Pointing at a recording's card in the Recordings drawer SHALL show the date and time the recording was made, in the
panel's date and time format and local time, followed by a photo's one fact when it has one. A photo or take saved
without that time SHALL be dated by its file's time. The kind SHALL stay in the card's accessible name.

#### Scenario: New take
- **WHEN** a person points at the card of a take made on 31 December 2026 at 17:45 local time in an English (US) panel
- **THEN** its tooltip reads Dec 31, 2026, 5:45 PM

#### Scenario: Older take
- **WHEN** the drawer lists a take saved before takes kept the time they were made
- **THEN** its tooltip gives its file's date and time

### Requirement: The viewer header lines up with the main header

The viewer's header SHALL have the main header's background and no line of its own. Its name SHALL have the app name's text style and start at its left edge and baseline, followed by the platform as a plain grey second word; a long name SHALL end in an ellipsis before the eye switch. Its actions SHALL end at the main header's right edge, with the main header's icon size and grey.

#### Scenario: Long name
- **WHEN** a person opens a stereo photo with a name longer than the room before the eye switch
- **THEN** the name ends in an ellipsis before Left, Right and Compare, and the photo and the bar still fit

#### Scenario: Any recording
- **WHEN** a person opens a photo, a stereo photo or a Hands take
- **THEN** its header has the Apps header's background and no line under it, the name then the platform in grey as XR Build then Apps, and Copy, More actions and Close at the Apps header's icon size and grey

### Requirement: A saved take frees the capture button

The Recorder keeps its last take after saving it; a take SHALL count as running only while it is arming, recording or saving. Once a take is saved, whichever way it ended, the capture button SHALL be ready and the next photo or take SHALL start without restarting XR Build. Each ended take SHALL add one line to Logs with its id, why it ended, its length and its partial reason.

#### Scenario: Stopped with the button
- **WHEN** a person presses the pressed capture button during a Hands take
- **THEN** the take is saved, the button returns to Record hands, and Logs reads that the take ended by user with its length

#### Scenario: Ended without the person
- **WHEN** a take ends because the headset sleeps, the time limit passes or the app stops
- **THEN** the button is no longer pressed, the next take or photo starts, and Logs names source-stale, maximum or target-stopped as the reason

#### Scenario: Cleaning up after Debug Tests
- **WHEN** Debug Tests ends its captures while the Recorder holds an already saved take
- **THEN** no stop request is sent for that take

### Requirement: A Hands take is named after its app

A take the Recorder saves from a running app SHALL be named after that app, the same name the app's photos take, on
Browser, Desktop, Station and Headset. A take recorded without an app SHALL keep the name Untitled take. A take saved
before this SHALL keep the name it was saved with, since it does not record its app. A name the person types SHALL
replace it as any rename does.

#### Scenario: Take in a running app
- **WHEN** a person records Hands while the app Sample runs in Browser
- **THEN** the saved take is named Sample on its card and in the viewer's title

#### Scenario: Take saved before
- **WHEN** the drawer lists a take saved as Untitled take before takes were named after their app
- **THEN** it still shows Untitled take, and its file is not rewritten

### Requirement: Video from the capture slot

The capture slot's context menu SHALL offer Video beside Photo and Hands. While a video records, the slot SHALL show the same video-camera glyph pressed red with the elapsed time, and the next press SHALL stop it. Desktop and Station SHALL record the app's own picture, and supported Chromium Browser runs SHALL record only the verified launch-owned preview viewport. Unverified Browser runs and Headset SHALL list Video disabled with the reason.

#### Scenario: Record and stop on Desktop
- **WHEN** a person chooses Video on a running Desktop app, presses the slot, then presses it again
- **THEN** one clip is saved and listed first in the Recordings drawer with its length

#### Scenario: Browser app
- **WHEN** a person records an owned Chromium preview and presses Stop
- **THEN** the existing Recorder lists a playable video of that preview

#### Scenario: Ownership changes
- **WHEN** the bound preview navigates, closes or can no longer be verified
- **THEN** recording ends without capturing another page and the existing store keeps any playable whole fragments

#### Scenario: Unsupported browser or unreported layout
- **WHEN** the running Browser preview does not have a verified capture route or cannot report a safe current video layout
- **THEN** Video is disabled and its reason says why

#### Scenario: The Browser layout changes
- **WHEN** the app's reported layout changes or its canvas is replaced during a Browser recording
- **THEN** recording ends and the existing store keeps any playable whole fragments

### Requirement: Stereo video records one eye

A video of a Desktop, Station or Browser run that shows two side-by-side eyes SHALL record the left eye alone at capture time, so its file holds one eye's picture. Its tile and viewer SHALL carry no Stereo mark, Left, Right or Compare choice, and the viewer's menu SHALL have one Save… command that saves the clip as it is stored. The viewer SHALL play any clip from its start when it opens and repeat it until Repeat, shared with the other formats, is turned off.

#### Scenario: Record a stereo run
- **WHEN** a person records a video of a 3D Desktop or Station run
- **THEN** the saved MP4 is one eye's width and shows only the left eye, and its viewer offers Save… and Delete only

#### Scenario: Record side-by-side Browser video
- **WHEN** a person records a side-by-side Browser preview
- **THEN** the saved MP4 contains only the left eye and has one Save… command

### Requirement: Recoverable, bounded video files

A clip SHALL be written as fragments and kept with a reason when it ends early. Its file SHALL decide its record (one whole fragment keeps it, none removes it; size and length come from the file), so two panels finishing one clip leave one outcome, even beside a delete. A live writer's clip SHALL not be finished by another, and a taken output name keeps its file and no clip. Recording SHALL not start below 1 GiB free or with free space unreadable and SHALL end saved under 256 MiB.

#### Scenario: Disk nearly full
- **WHEN** free space falls below 256 MiB during a recording
- **THEN** the recording stops, the clip stays playable and says the disk was almost full

### Requirement: Video format setting

The Recorder's settings SHALL offer a Video format choice (MP4 · H.264 by default, HEVC and AV1) that lists only the formats this PC's GPU records, applies to the next video, and keeps a saved format that is no longer offered visible as not offered.

#### Scenario: Format the GPU cannot record
- **WHEN** a GPU has no hardware AV1 encoder
- **THEN** AV1 is not listed, and a video started in a format that no longer opens is refused with the reason

### Requirement: Live, bounded Browser encoding

A supported Browser preview SHALL be encoded live with the selected available hardware format into the existing fragmented video store, with the preview's shape kept inside a 1920×1080 bound. The writer SHALL bound its queue, count dropped frames, retain a still picture for the elapsed time and stop with the run or panel.

#### Scenario: A still preview
- **WHEN** a Browser preview remains still while video records
- **THEN** the saved clip holds that picture for the elapsed recording time

#### Scenario: Hardware encoding unavailable
- **WHEN** the selected format's hardware encoder does not open
- **THEN** recording is refused with its reason and software encoding is not substituted
