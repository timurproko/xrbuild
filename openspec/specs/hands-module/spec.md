# hands-module Specification

## Purpose

Provides a stable Hands configuration surface centred on the selected skeleton source, independently of optional synthetic or acquisition diagnostics.

## Requirements

### Requirement: Core-owned Hands surface

Hands SHALL remain accessible without optional input/tool plugins or compiled viewers. `/hands/` SHALL be the sole Hands page, titled Hands, with the 3D viewer beside one side panel of Setup, Transform, Display, Post-process and Log tabs, present with Start and status from the first paint, and no recording section. Old diagnostic routes and `/hand-tracking/` SHALL return normal not-found responses without redirects, and no separate diagnostic page or link SHALL remain.

#### Scenario: Diagnostic plugin absent
- **WHEN** the user opens Hands without the optional hand tools plugin or checked tool build
- **THEN** the core layout, provider picker and available core controls still open without recording placeholders

#### Scenario: Diagnostic installed
- **WHEN** the optional recording implementation is available
- **THEN** Hands still exposes no recording UI or second diagnostic page, while retained recorder code and stored data remain intact

#### Scenario: Old route requested
- **WHEN** a client requests `/hands-diagnostics`, `/hands-diagnostics/`, `/hand-tracking`, `/hand-tracking/` or their children
- **THEN** the panel returns its normal not-found response with no redirect or old page startup

#### Scenario: Reload keeps the selected tab
- **WHEN** the page reloads or the panel restarts
- **THEN** the previously selected tab shows from the first paint and Start appears disabled, never hidden, until live controls load

### Requirement: Minimal provider picker with availability

Hands SHALL lead the viewer toolbar with Start/Stop and show the session status in the header. The Setup tab SHALL hold the autosaving Skeleton provider, listing only workspace-installed trackers. Selection SHALL save silently, retain missing identities and offer inline retry. Acquisition SHALL keep its launch source until Stop. Diagnostics SHALL go to the Log tab, with no viewer centre text, Save/Reload, recording UI or generated substitutes.

#### Scenario: Saved source unavailable
- **WHEN** the chosen provider is disabled, missing or failed
- **THEN** Hands retains and labels that option without selecting a replacement or routine availability prose

#### Scenario: Installed but not started
- **WHEN** a source is installed and enabled but no run has checked its device
- **THEN** the compact Start control does not claim hardware is connected or running, and no separate not-started sentence appears

#### Scenario: Built-in sources hidden
- **WHEN** only built-in synthetic, replay or browser sources and one installed tracker exist
- **THEN** the list offers the installed tracker, while a hidden source that is already the saved choice stays listed

#### Scenario: Standalone live session not available
- **WHEN** the standalone session runtime is missing, outdated or unsupported on this platform
- **THEN** the hand view stays idle and Start stays disabled with the concrete reason in the Log tab, without starting a full host or fabricating provider frames

#### Scenario: Explicit live delivery replaces page-only idle
- **WHEN** the person starts the saved selected provider and valid session frames arrive
- **THEN** the viewport shows those actual hands through the shared SDK adapter
- **AND** before Start it shows no hand and no centre text or cached app history

#### Scenario: Non-live data is not provider input
- **WHEN** calibration data or replay is available
- **THEN** it does not impersonate the selected provider's live hand

#### Scenario: Source Save independent of tools
- **WHEN** the person selects a provider while an adjustment edit is unfinished
- **THEN** only source selection is saved, without committing/discarding that edit, starting acquisition or switching a running app's source

#### Scenario: Selection save fails
- **WHEN** saving a selected provider fails
- **THEN** a short inline error and retry preserve the unsaved selection without a success claim

#### Scenario: Source draft differs from session
- **WHEN** the person edits or saves another source while a session is active
- **THEN** the active provider remains identified separately and Stop remains available for that session
- **AND** a different source cannot start until the active session has stopped and its source choice is saved

### Requirement: Passive navigation and safe preference writes

Opening Hands or listing providers SHALL NOT start capture, inference, a tracking runtime, an XR session or an installation. Preference writes SHALL require the current revision and preserve unrelated state. Invalid or unsafe saved state SHALL produce an actionable error without reset or overwrite. Clean editors SHALL incorporate newer revisions automatically; conflicts with unfinished edits SHALL remain visible and recoverable without silent overwrite.

#### Scenario: Open Hands
- **WHEN** the user navigates to Hands
- **THEN** no camera permission request, native capture, runtime startup or settings-file creation occurs

#### Scenario: Conflicting edit
- **WHEN** a stale editor saves a source after another writer changed that same choice
- **THEN** the save fails with a conflict, the newer selection is preserved and the unsaved choice remains available for explicit retry after review

#### Scenario: Malformed state
- **WHEN** saved Hands state is malformed or linked outside the owned state boundary
- **THEN** Hands reports the problem without creating replacement defaults

#### Scenario: Another client edits an unrelated field
- **WHEN** a newer profile changes no field involved in a pending local edit
- **THEN** Hands can refresh the base and retry only the local changed fields against the latest revision without overwriting the other client's changes

#### Scenario: Another client changes an edited field
- **WHEN** the latest profile differs from the local edit's original base in the same field
- **THEN** Hands preserves both the latest saved value and pending local intention, reports a short conflict and requires explicit review/retry rather than an automatic overwrite

### Requirement: Shared adjustment profile

Hands SHALL own position, size and appearance in the same workspace profile as source selection. Missing adjustment fields SHALL inherit exact current defaults without a read-time rewrite. Source and adjustment writes SHALL share revision checking and atomic exclusion, preserve unrelated fields and never reset provider calibration.

#### Scenario: Existing source-only profile
- **WHEN** a profile contains only the existing source selection and metadata
- **THEN** the effective offset is zero, size is one and appearance matches the current standard drawing without modifying the file

#### Scenario: First Apply with initial source
- **WHEN** no profile file exists and Hands displays one inferred initial real source
- **THEN** the first committed adjustment pins that same choice with revision/conflict protection, without selecting synthetic fallback or replacing a saved source

#### Scenario: Source picker races adjustment Apply
- **WHEN** source selection and a committed adjustment use the same starting revision
- **THEN** at most one write succeeds on that revision and the other safely refreshes/reconciles or reports a conflict without losing the winner's source or adjustments

#### Scenario: Adjustment with unavailable source
- **WHEN** the saved source is unavailable and the person commits valid adjustments
- **THEN** Hands retains that source identity and saves the adjustments without starting or replacing the provider

### Requirement: Bounded position and size settings

Hands SHALL accept finite XYZ offsets in panel-space millimetres, each from -150 to 150 with default zero, and a finite uniform size from 0.5 to 1.5 with default one. X SHALL mean right, Y up and Z toward the viewer. Wrong types, non-finite or out-of-range stored/submitted values SHALL be rejected with a visible field-specific reason, without silently replacing the saved profile.

#### Scenario: Invalid persisted size
- **WHEN** stored size is outside 0.5 through 1.5 or has the wrong type
- **THEN** Hands and launch preparation report the offending field and permitted range without overwriting the file or starting acquisition

#### Scenario: Invalid offset submission
- **WHEN** an offset is non-finite or exceeds the allowed range
- **THEN** Apply fails visibly and the last saved and running profiles remain unchanged

### Requirement: Bounded appearance settings

Hands SHALL provide separate joint/bone visibility, diameters, colours and shared skeleton opacity, plus indicator visibility, diameter, colour and opacity. Defaults SHALL be visible joints/bones/indicator; diameters 15/15/30 mm; linear colours [0,.541,1]/[0,.482,1]/[1,1,1]; opacities .333/.9. Invalid values SHALL be rejected visibly.

#### Scenario: Appearance bounds
- **WHEN** diameters, opacities or colours are submitted
- **THEN** joints accept 1..40 mm, bones 1..30 mm, indicator 1..60 mm, opacities 0..1, colours exactly three finite linear components 0..1, and visibility only booleans

#### Scenario: Default colour round trip
- **WHEN** the default profile is displayed using colour pickers and an unrelated setting is applied
- **THEN** the exact default linear colour components remain unchanged rather than being quantized by the picker

### Requirement: Grouped adjustment controls and explicit Apply

Hands SHALL provide the Transform and Display tabs in the side panel. Presets and Reset to defaults SHALL live in the shared presets menu in the tab bar rather than in each tab. Finished edits, slider drags and resets SHALL save automatically into the selected preset, without Apply.

#### Scenario: Reset one group
- **WHEN** the user chooses Reset to defaults in the presets menu
- **THEN** geometry returns to defaults (offset zero, size one) and saves immediately; selected source and provider calibration remain unchanged

#### Scenario: Appearance reset
- **WHEN** the user chooses Reset to defaults in the presets menu
- **THEN** default standard drawing saves immediately together with geometry, while the source remains unchanged

#### Scenario: Drag without Apply
- **WHEN** the user drags a slider or previews a color
- **THEN** values apply while dragging, with at most one save in flight that always ends on the latest value, without Apply

#### Scenario: Committed field and switch
- **WHEN** the person commits a number field or toggles a switch
- **THEN** that finished change saves and delivers once, retaining validation and exact untouched linear colors

#### Scenario: Choosing a preset
- **WHEN** the person chooses a preset and then changes a value
- **THEN** the change is saved into that preset, which stays checked, and no other preset changes

#### Scenario: Selection changes during a save
- **WHEN** another preset is selected while a save is in flight
- **THEN** that save completes against the preset it started with

### Requirement: Honest Apply delivery status

Committed valid adjustments SHALL persist and reach the current managed run without switching its acquisition source. Successful saves SHALL be quiet. Failed saves or delivery SHALL show a short inline error and retry; pending delivery SHALL NOT be claimed as applied. Existing geometry release/filter resets and run-bound acknowledgement safety SHALL remain. Navigation SHALL remain passive.

#### Scenario: No running app
- **WHEN** the user commits adjustments with no managed run
- **THEN** they save silently for future launches without starting a provider or showing a saved-for-next-launch line

#### Scenario: Running app disconnected
- **WHEN** adjustments save but the current run cannot acknowledge them
- **THEN** Hands reports a short delivery error and offers retry without requiring another edit or reporting successful application

#### Scenario: Unsaved source draft
- **WHEN** a provider save is pending or failed and an adjustment is committed
- **THEN** the adjustment changes neither the saved source nor the running source and the failed provider intention remains recoverable

#### Scenario: Geometry is delivered
- **WHEN** a committed geometry change reaches a running app
- **THEN** existing held interactions release without a click and filters reset before the next adjusted frame
- **AND** appearance-only or equivalent geometry changes keep the existing non-reset behavior

#### Scenario: Active live view
- **WHEN** a standalone live session owns the view and an adjustment saves
- **THEN** that session alone applies and acknowledges its owned profile at a frame boundary, without idle preview polling taking ownership

#### Scenario: Notifications or responses arrive out of order
- **WHEN** an own notification races its response, another writer returns to an old revision hash, or an old delivery poll completes after a save/retry
- **THEN** stale results cannot erase a pending conflict, revert the profile or report success for the wrong delivery

### Requirement: No generated or laboratory modes

Hands SHALL NOT expose fixtures, browser hand-landmark acquisition, general surface inspection, two-view fusion or benchmarks. Fixture and laboratory benchmark/comparison code/tests SHALL remain removed; the live raw/corrected overlay SHALL NOT create a laboratory mode. Browser landmark/fusion source SHALL stay unwired for a future provider, preserving calibration/recording dependencies. Synthetic SHALL remain an ordinary installed provider choice, never a preview/fallback.

#### Scenario: Hands opened idle
- **WHEN** Hands opens without a live provider session
- **THEN** no generated hand, fixture action or automatic Synthetic choice appears

#### Scenario: Mixed dependency removed
- **WHEN** obsolete laboratory code shares a helper with calibration or recording compatibility
- **THEN** the required helper remains independently usable without importing the removed engine

### Requirement: Independent calibration boundary

Hands SHALL NOT contain a Calibration tab or camera calibration action. Camera calibration SHALL be available through the independent Calibration module at `/calibration/`, retaining its source, stored results and format validators. Its documented output SHALL identify a B-to-A camera transform bound to serials and profiles, not an app-hand adjustment; delivering the independent module SHALL NOT migrate or delete its data.

#### Scenario: Hands opened
- **WHEN** the user opens Hands
- **THEN** camera calibration is not offered as a Hands tab and no camera measurement is started

#### Scenario: Existing calibration retained
- **WHEN** the independent Calibration module replaces the removed viewer's calibration UI
- **THEN** persisted calibration keys and validated scalar formats remain readable and unchanged

#### Scenario: Future consumer documented
- **WHEN** another module consumes the documented calibration output
- **THEN** its contract requires current serial/profile/hash validation and does not imply app profile application, temporal synchronization or physical accuracy

### Requirement: Existing recordings remain readable

Recorder implementations and list/import/read/export/playback compatibility for pose CSV, RGB, RGB-D and paired recordings SHALL remain intact but unmounted and unreachable from Hands. Their original coordinates, timing and provenance SHALL remain unchanged. Removing their page UI SHALL NOT delete or rewrite stored recordings. Future UI placement is outside this change.

#### Scenario: Existing CSV replay
- **WHEN** the Hands page is simplified
- **THEN** the existing CSV reader/replay implementation remains available in source without migration or relabelling of stored data, but Hands offers no recording action

#### Scenario: Existing media replay
- **WHEN** recording UI is removed
- **THEN** RGB/depth and paired-media readers remain intact without requiring model re-inference or two-view fusion, and stored files remain untouched

### Requirement: New hand recording requires an actual session

Retained selected-provider recorder code SHALL require actual session frames and a compatible versioned provenance contract, never fabricated provider frames. Hands SHALL NOT mount recorder UI, legacy recording tools or a recording-needs-session notice. Removing that UI SHALL NOT delete its implementation or existing storage.

#### Scenario: No stream for recording
- **WHEN** Hands opens without a supported live recording producer
- **THEN** it shows no Record section, placeholder or pretend-working capture action and generates no replacement frames

#### Scenario: Legacy provenance retained
- **WHEN** retained recording compatibility code reads old camera-relative or camera-metric data
- **THEN** it does not silently stamp it as canonical provider data or adjust it twice through the global profile

### Requirement: Shared profile view and minimal component slots

Hands SHALL retain its shared SDK view and applied global profile without diagnostic filtering overrides. It SHALL host optional installed post-processing and grouped commit-time adjustments, with no Record tab. A free live-control position SHALL remain above Skeleton provider. Calibration remains independent. View/Reset/fullscreen SHALL affect scene state only.

#### Scenario: Global controls applied
- **WHEN** the person finishes an adjustment
- **THEN** the existing revision-safe profile operation persists and delivers it independently of source intention and calibration/recording storage

#### Scenario: Parallel components connected
- **WHEN** post-processing or live-session components are integrated
- **THEN** they retain the persistent provider/selector roots and shared view/snapshot/request boundary without replacing the page or moving active-session profile ownership

#### Scenario: Idle metrics
- **WHEN** no tracked stream feeds the active view
- **THEN** tracking fps is unavailable and render fps measures actual rendering rather than a fabricated provider rate

### Requirement: User data survives source cleanup

Removing old feature code SHALL NOT delete, migrate or rewrite user preferences, calibration, recordings, exports, models, caches or projects. Existing explicit tool operations SHALL retain validated user-owned storage behavior. Opening Hands or saving global source/adjustments SHALL NOT mutate calibration or recording files.

#### Scenario: Page opened or source saved
- **WHEN** Hands opens or saves the global source/profile
- **THEN** existing calibration/preferences/recordings remain byte-identical unless a separate explicit operation intentionally writes them

### Requirement: Simple post-processing selector

Hands SHALL show its independent post-processing selector below Skeleton provider only when at least one mesh plugin is installed. It SHALL offer None and installed plugins with existing settings and status; a missing saved choice SHALL remain visible when the selector is shown. Without installed plugins the entire section SHALL be hidden, including heading and empty text, without changing stored selection. Opening it SHALL not start capture, processing or installation.

#### Scenario: Empty installation
- **WHEN** no mesh plugins are installed, regardless of a retained saved choice
- **THEN** Hands shows no post-processing heading, selector, status or empty-state sentence and does not alter saved state

#### Scenario: Selected plugin unavailable
- **WHEN** at least one mesh plugin is installed and the saved plugin is missing, disabled or failed
- **THEN** the selector retains its saved identity and skeleton-fallback reason without automatic replacement

#### Scenario: Plugin installed
- **WHEN** at least one mesh plugin is installed
- **THEN** existing controls appear below the provider and status accurately distinguishes saved configuration from supported current-run delivery

### Requirement: Next-run selection and context notice
The selector SHALL save only post-processing selection/settings under common revision discipline, independently of source and adjustment drafts. Hands sessions and managed desktop runs SHALL follow committed configuration, with next-run guidance for older consumers. Offline packages SHALL freeze the committed selection; browser previews and web builds SHALL remain excluded. Stage ordering and bypass controls SHALL remain absent.

#### Scenario: Save independently
- **WHEN** the person saves the mesh selection while source or adjustment drafts are dirty
- **THEN** those drafts remain unsaved, the running skeleton source is unchanged, and only supported post-processing delivery is attempted

#### Scenario: Context limitation
- **WHEN** the section is displayed
- **THEN** its context information identifies Hands live sessions, desktop apps run from this panel and offline packages as supported, and browser previews and published web builds as excluded

### Requirement: Honest live session states and rates

Hands SHALL distinguish Not started, Starting, Running, Running but no hands detected, Stalled, Stopping, Failed with reason, and Stopped compactly on or beside Start/Stop, in fps chips and viewport feedback. Rejected observations SHALL have counted non-fatal feedback. Tracking fps SHALL derive from valid session frames and frame age from mapped capture time. Unavailable measurements SHALL remain unavailable. Start SHALL return only after owned teardown, never remain permanently Stopping.

#### Scenario: Running with hands
- **WHEN** fresh valid frames contain hands
- **THEN** status shows Running, source identity, observed tracking rate and frame age, and the header tracking chip reflects those frames

#### Scenario: Running with no detection
- **WHEN** fresh valid frames contain zero hands
- **THEN** status says Running but no hands detected, the hand view is empty and capture rate continues to reflect actual received frames

#### Scenario: Failure or no frames yet
- **WHEN** startup fails or a running worker has not delivered a fresh valid frame
- **THEN** the view remains empty and reports the provider's bounded reason or waiting/stalled state without claiming no detection from missing data

#### Scenario: Explicit Stop
- **WHEN** Stop completes
- **THEN** status says Stopped, the tracking chip is unavailable and no old hands or active test holds remain
- **AND** the provider has ended, ownership is released and the button is enabled Start for an available saved source

#### Scenario: Isolated rejection remains recoverable
- **WHEN** a malformed provider observation is dropped during live tracking
- **THEN** compact feedback exposes its count and rejected value kind and joint index when applicable without an immediate Failed badge or synthetic replacement
- **AND** valid subsequent frames continue to supply real tracking metrics

#### Scenario: Failure has completed cleanup
- **WHEN** a failed session completes cleanup
- **THEN** its failure reason remains reportable, local retired/stopping flags are cleared before terminal controls render, and Start is available without false Busy on its own leftovers

#### Scenario: Stalled input resumes or times out
- **WHEN** input is Stalled and no fresh frame is available
- **THEN** tracking fps shows a dash and old hands and holds remain cleared
- **AND** fresh input resumes tracking automatically, or bounded liveness expiry ends and joins acquisition before Start is offered with a clear timeout reason

### Requirement: Live viewport shares applied app semantics

Session frames SHALL pass through the same validated applied profile, canonical ingress, selected correction policy, gestures, scene mapping and standard drawing as managed apps. Off SHALL retain default filtering exactly. Geometry SHALL apply once. Committed edits SHALL distinguish persistence from session application and retain the running source. There SHALL be no Apply button; unfinished or invalid edits SHALL NOT change live input.

#### Scenario: Same frame and profile
- **WHEN** Hands and an app process equivalent source frames, clocks and applied profiles
- **THEN** their processed hand positions, size, gestures and standard appearance agree without a second geometry transform

#### Scenario: Apply while holding
- **WHEN** changed geometry is committed immediately during pinch or drag
- **THEN** shared SDK cleanup releases the hold without click, clears old filter state and acknowledges the new session-bound profile only after application
- **AND** an appearance-only commit changes drawing without releasing that hold or altering acquisition

#### Scenario: Delivery fails after save
- **WHEN** profile persistence succeeds but the viewport does not acknowledge application
- **THEN** Hands says saved but live delivery failed rather than Applied, and retains the last valid applied snapshot

#### Scenario: Correction mode agrees
- **WHEN** Hands and an app use the same preset and correction policy
- **THEN** neither consumer introduces a private smoothing, prediction or correction override

### Requirement: Real-session interaction checks

Hands SHALL offer one object, a cube, sphere or Suzanne chosen in Setup at a set position in front of the screen frame, that the current session hand can pinch or grab to pick up through the shared SDK interaction path. A held object SHALL keep its offset from the hand and turn with the palm. Holds SHALL clear on no hands, staleness, geometry reset, Stop, failure or disposal. It SHALL NOT use generated poses or count mouse actions as evidence of tracked-hand success.

#### Scenario: Live pinch and drag
- **WHEN** the current session hand pinches or grabs the object and moves or rotates
- **THEN** the object follows the processed hand and turns with the palm through shared SDK events, and returns to its set position on Reset

#### Scenario: Discontinuity while dragging
- **WHEN** tracking becomes stale or the session stops while the object is held
- **THEN** the object is released without a click and late old frames cannot resume the hold

### Requirement: Paired numeric adjustment rows

Each numeric adjustment SHALL have its label above one row with a number input on the left and synchronized slider on the right, all sliders in a tab sharing one width. Both controls SHALL retain existing bounds, steps and validation. Color swatches SHALL sit at the row end, aligned with the panel's content edge. The panel SHALL fit narrow widths without horizontal scrolling in light and dark themes.

#### Scenario: Display checkboxes
- **WHEN** the person opens the Display tab
- **THEN** joints, bones and the pinch/grab indicator are checkboxes shown directly, each saved on change

#### Scenario: Every numeric setting has paired controls
- **WHEN** the person opens Transform or Display
- **THEN** X (mm), Y (mm), Z (mm), Size, Joint diameter (mm), Bone diameter (mm), Skeleton opacity, Skeleton shininess, Indicator diameter (mm) and Indicator opacity each show one labelled number-and-slider row

#### Scenario: Number and slider stay synchronized
- **WHEN** the person edits either control of a numeric setting
- **THEN** its paired control reflects that setting's finite valid value without changing other settings
- **AND** the number input still accepts every value valid under the existing bounds and steps

#### Scenario: Existing commit timing and validation remain
- **WHEN** the person types a number or drags a slider
- **THEN** typing does not save until committed by change or Enter, while slider drags apply live without duplicate saves
- **AND** invalid number values retain field errors without changing saved or running state

#### Scenario: Compact sidebar in both themes
- **WHEN** adjustments are displayed in light or dark at the normal panel width or in a 320-pixel-wide panel
- **THEN** each number and slider remain beside one another, color swatches stay at their row end, and the content requires no horizontal scrolling

### Requirement: Actionable Hands ownership recovery

Hands SHALL distinguish its own draining acquisition from a different live owning page. Explicit Start SHALL automatically reconcile stale same-page or failed/dead same-panel ownership. Genuine live-page contention SHALL expose an explicit take-over action that requires authenticated authorization and completed old-worker teardown before capture starts. Reload SHALL NOT leave permanent stale Busy or silently start capture.

#### Scenario: Same page or failed session remains recorded
- **WHEN** a page requests Start after failure or stop and its own stale session remains recorded
- **THEN** it completes bounded recovery rather than showing another-page Busy or a permanently disabled Stopping button

#### Scenario: Another live page owns Hands
- **WHEN** a different live Hands page owns acquisition
- **THEN** Busy accurately identifies contention and an enabled explicit take-over action is offered
- **AND** taking over cannot overlap provider processes or target a replacement owner through a stale response

#### Scenario: Page reload
- **WHEN** the person reloads Hands during or after a failed/stalled session
- **THEN** the old page's session is retired and drained, navigation starts no device, and the next explicit Start can acquire after verified cleanup

### Requirement: Post-processing delivery status contract
Post-processing status SHALL expose owner identity, desired saved revision, requested/applied generation, preparation state/progress/failure reason and current consumer drawing generation where supported. Missing evidence SHALL remain unknown. Skeleton-session acknowledgement SHALL not count as processor or drawing acknowledgement. Configuration persistence SHALL succeed independently of optional delivery failure.

#### Scenario: Saved but still preparing
- **WHEN** desired settings are persisted and their processor generation has not completed preparation
- **THEN** backend status distinguishes saved/applying from applied/drawing, exposes Preparing and leaves skeleton controls and acquisition unaffected

#### Scenario: Applied but not drawn
- **WHEN** a processor acknowledges a generation but no compatible SDK reports current valid drawing for it
- **THEN** status identifies applied settings without claiming the mesh is visible

#### Scenario: Hands owns mesh delivery
- **WHEN** an explicit Hands session is active and has a compatible mesh gateway
- **THEN** backend save/retry/status operations target that session's mesh run and never start a second provider or confuse its evidence with a managed app

#### Scenario: No Hands mesh session yet
- **WHEN** Hands is open but neither an explicit Hands session nor a compatible managed desktop run owns processing
- **THEN** backend configuration/status operations start no mesh or provider and do not claim live mesh delivery

### Requirement: Declared post-processing controls

The selected plugin's declared settings SHALL render generically as labelled number-left/slider-right rows, select dropdowns and boolean switches. Bounds, steps, defaults and hints SHALL come from the declaration. Paired numbers SHALL remain synchronized and usable at normal and narrow widths in light and dark themes. Core SHALL contain no plugin-specific control behavior or wording.

#### Scenario: Mixed declared settings
- **WHEN** an installed plugin declares number, select and boolean settings with arbitrary valid keys
- **THEN** only its declared settings appear with their own labels, defaults, options and hints using the shared Hands control style
- **AND** each numeric setting has its label above a number input on the left and a slider on the right, without horizontal overflow at a 320-pixel sidebar width

#### Scenario: Plugin identity and visibility
- **WHEN** at least one plugin is installed and None or a missing/unavailable saved plugin is selected
- **THEN** the section remains visible with None and installed choices and retains a missing saved identity without selecting a replacement
- **AND** the entire section is hidden only when no plugin is installed, without altering saved selection or starting any runtime

### Requirement: Finished post-processing edits persist safely

Valid finished edits SHALL save immediately without routine Save or Reload. Intermediate or invalid input SHALL not persist or deliver. Writes SHALL preserve unrelated fields and unfinished drafts, safely rebase nonconflicting changes and retain same-field conflicts for explicit review/retry or use-saved recovery. Rapid commits SHALL not lose the newest intention or overwrite it with older responses.

#### Scenario: Number and slider commit timing
- **WHEN** the person types a number or drags its slider
- **THEN** paired preview updates alone do not save
- **AND** valid change, Enter, number-stepper completion or slider release commits once; duplicate completion events do not cause duplicate writes
- **AND** invalid input keeps a field error without changing the saved or live setting

#### Scenario: Select and switch commit timing
- **WHEN** the person chooses a plugin, None or an option, or toggles a boolean
- **THEN** the finished change saves immediately without a submit action and retained per-plugin values survive switching away and back

#### Scenario: Concurrent unrelated write
- **WHEN** another editor changes source, adjustments or another unedited plugin setting before a local commit
- **THEN** only the locally committed changes are reconciled against current profile and catalog revisions without overwriting that writer or unfinished local fields

#### Scenario: Concurrent same-field write
- **WHEN** another writer changes the same edited value or selection from its original base
- **THEN** the editor preserves the newer saved value and local intention, shows the conflict and requires explicit review before retrying or using saved

#### Scenario: Save in flight or component retired
- **WHEN** another finished edit occurs during a pending save, or the component is disposed before a response arrives
- **THEN** older completion cannot erase the newer edit, mark it applied or resurrect retired UI work

### Requirement: Acknowledgement-fenced post-processing feedback

Compact status near the controls SHALL distinguish saved, applying, Preparing, Applied and Failed using current owner/run, saved revision and configuration-generation evidence. Applied SHALL require the desired requested generation to be acknowledged, never just saved, written or skeleton-acknowledged. Failure SHALL retain saved choices and expose a reason and explicit Retry. Missing evidence SHALL not imply success or drawing.

#### Scenario: Saved before configuration acknowledgement
- **WHEN** persistence succeeds while the desired configuration generation is still pending
- **THEN** the UI reports applying or Preparing, never Applied, even if an older generation was applied

#### Scenario: Repreparation while input continues
- **WHEN** a plugin-declared reprepare setting is committed and current delivery reports Preparing
- **THEN** the control shows Preparing with available bounded progress, keeps saved choices and does not stop the skeleton session or demand relaunch of a compatible consumer

#### Scenario: Acknowledged settings without drawing
- **WHEN** the current desired generation is acknowledged for the matching run, plugin and saved configuration but no drawing generation is reported
- **THEN** the UI may say Applied but does not claim that a mesh is visible

#### Scenario: Delayed status or changed owner
- **WHEN** a poll, save or retry response belongs to an older request, revision, generation or retired run
- **THEN** it cannot replace newer feedback or report the current desired settings applied

#### Scenario: Delivery failure and retry
- **WHEN** preparation or live application fails after a successful save
- **THEN** a short reason and Retry appear without erasing the desired values or retrying automatically
- **AND** Retry targets the current run and saved revision without rewriting the profile or starting an idle consumer

#### Scenario: No active or compatible consumer
- **WHEN** there is no active mesh consumer or it cannot acknowledge live configuration
- **THEN** saves remain valid and navigation/edits start no capture or processor, while the UI avoids Applied and gives capability-appropriate relaunch guidance when needed

### Requirement: Session-bound optional mesh viewport
An explicit live Hands session SHALL feed copies of its final sampled pose to optional mesh processing and draw returned geometry through shared standard SDK drawing and compensation. Geometry profile, hand identity, settings generation and topology changes SHALL retire incompatible mesh. Stop, stale/empty input, failure and page disposal SHALL clear mesh. Replay and idle navigation SHALL not implicitly create a live mesh consumer.

#### Scenario: Final sampled pose is dispatched
- **WHEN** an active session receives frames under nonidentity global size/offset and the mesh service is ready
- **THEN** the processor receives the same adjusted, filtered, sampled pose used by the viewport and interaction, with observation provenance and no second adjustment

#### Scenario: Live None or plugin replacement
- **WHEN** None, another plugin or changed settings are committed during Hands acquisition
- **THEN** old-generation geometry retires immediately, contained processing is configured or replaced safely and skeleton filters and held interactions are unchanged

#### Scenario: Mesh and skeleton switches are independent
- **WHEN** post-processing is enabled with any combination of Joints and Bones switches
- **THEN** valid mesh is shown independently and those switches alone govern skeleton components, including during preparation or mesh failure

#### Scenario: Discontinuity and disposal
- **WHEN** a geometry profile changes, input becomes stale/empty, or Stop/failure/disposal retires the session
- **THEN** old mesh and drawing evidence clear before the next render and late replies cannot reattach geometry to a replacement session

#### Scenario: Appearance changes while holding
- **WHEN** only appearance changes during a held interaction
- **THEN** mesh colour and skeleton appearance update without releasing the hold, restarting acquisition or invalidating compatible topology

### Requirement: Viewer reference scene

The viewer SHALL show an endless grid and a monitor frame in the screen plane, a bottom-left orientation widget and the centre object, each on by default and toggled from View. The frame SHALL follow the Monitor resolution (4K by default, 2K or custom). Hands SHALL be drawn where they physically are relative to the frame; the Transform offset changes only what apps receive. Left drag SHALL orbit, middle drag pan and right drag zoom, without smoothing.

#### Scenario: Hands relative to the screen
- **WHEN** a Transform offset is set and a tracked hand is in front of the screen's top-left corner
- **THEN** the viewer draws that hand in front of the frame's top-left corner

### Requirement: Hands log tab

The Log tab SHALL list provider start and stop events, diagnostics and failure reasons as rows with a source badge, message and time, newest last and bounded, with a clear action.

#### Scenario: Provider lifecycle
- **WHEN** a session starts, runs and stops
- **THEN** the log shows one starting, one started, one stopping and one stopped row

### Requirement: Post-processing layers

The Mesh tab SHALL follow Display and offer an Add layer single-choice picker of installed post-processing plugins; choosing one replaces the running layer because one hand-mesh layer runs at a time. A chosen plugin SHALL show as a layer card with its settings, a live status badge, an on/off switch and a remove action. A plugin whose runtime is missing SHALL stay selectable and show Install when it exports a setup. With none installed, the tab shows a short empty note.

#### Scenario: Adding a layer that needs prerequisites
- **WHEN** the person adds a post-processing plugin whose runtime is not installed
- **THEN** it becomes the saved layer with an Install action instead of an unavailable label

#### Scenario: Switching a layer off
- **WHEN** the person turns off a layer's switch in its card corner
- **THEN** the layer and its settings stay saved, no mesh runs, and turning it on again resumes it

#### Scenario: Cancelling an install
- **WHEN** the person presses Cancel while an install runs
- **THEN** the install stops, its downloads are kept, and the next Install continues where it stopped

#### Scenario: Installing prerequisites
- **WHEN** the person presses Install and accepts the shown downloads, sizes and licences
- **THEN** the plugin's setup runs as a panel job with live output, Restart waits for it, and the layer becomes ready when it finishes
- **AND** progress follows one core contract for every plugin, showing each step's percent or running time

### Requirement: Resizable side panel

Hands and Debug SHALL share a 340-pixel default sidebar width independent of initial stacked layout measurements and retain independent saved widths, with the shared 270-pixel compact minimum. Hands tabs SHALL use labels when they fit, then gear, 3D-axes, eye, hand and console icons for Setup, Transform, Display, Mesh and Log. Only when icons cannot fit SHALL tabs overflow into the more menu, retaining the selected tab and accessible names.

#### Scenario: Narrow side panel
- **WHEN** the person drags the splitter until not every tab fits
- **THEN** labels first become icons, and only further narrowing moves tabs into the more menu; choosing one there selects it while preserving accessible names

#### Scenario: Icon identities
- **WHEN** Hands tabs switch from labels to icons
- **THEN** Setup uses a gear, Transform uses 3D axes, Display uses an eye, Mesh uses a hand and Log uses a console

#### Scenario: Compact tabs
- **WHEN** the sidebar narrows past the space needed by text labels
- **THEN** all five icons remain available without a more button until even the icons cannot fit

### Requirement: Viewer display menu

The viewer toolbar SHALL offer a Display multi-select after Reset, separated from it, listing Skeleton and the active post-processing mesh layer by name. With correction enabled it SHALL also offer a Raw skeleton checkbox for a faint provider overlay. Choices SHALL only affect viewer drawing, remembered in the browser, without changing saved adjustments or stopping a layer. Mesh color/brightness SHALL remain view-only and mesh opaque.

#### Scenario: Hiding the skeleton
- **WHEN** the person unchecks Skeleton while the mesh runs
- **THEN** the viewer draws only the mesh, and the saved joint and bone settings stay unchanged

#### Scenario: Raw comparison
- **WHEN** correction is enabled and Raw skeleton is checked
- **THEN** Hands draws the matched raw provider capture faintly behind the corrected skeleton with the same user transform and scene mapping
- **AND** raw overlay joints never feed interaction, gestures or mesh

#### Scenario: Raw comparison unavailable
- **WHEN** correction is Off, a frame is bypassed or its identity/configuration pairing is retired
- **THEN** no stale raw/corrected pair is drawn and the raw comparison does not imply correction succeeded

### Requirement: Start explains why it cannot run

Start SHALL stay clickable when the only obstacle is the provider choice: no available skeleton provider is chosen, the chosen one is unavailable, or it is an app-only provider. Clicking Start then SHALL start nothing and SHALL show a warning toast in the bottom-right corner with the reason and an action that opens Setup. The toast SHALL close by itself once Start can run, and its close button SHALL sit in the top-right corner, level with the title.

#### Scenario: No provider chosen
- **WHEN** the person clicks Start without an available skeleton provider selected
- **THEN** no session starts, a toast says to choose an available skeleton provider and offers Open Setup, and it closes once a usable provider is chosen

### Requirement: Unified hands presets menu

Hands SHALL offer one presets menu from an outlined-sliders icon at the end of the side panel's tab bar, on the Setup, Transform, Display and Mesh tabs only. A preset SHALL store the skeleton provider and every Transform, Display and Mesh value at once, including the Mesh layer and its settings. Presets SHALL be saved in the selected workspace, and presets saved earlier in a browser SHALL be imported once.

#### Scenario: Where the presets menu shows
- **WHEN** the person switches between the Hands side-panel tabs
- **THEN** the shared outlined-sliders icon shows on Setup, Transform, Display and Mesh, is hidden on Log and retains its Presets accessible label

#### Scenario: Older presets
- **WHEN** the browser holds presets saved before presets moved to the workspace, including older per-tab presets
- **THEN** they are added to the workspace presets once, with a numbered suffix for a name that already exists, and removed from browser storage

#### Scenario: Another browser
- **WHEN** the person opens Hands for the same workspace in another browser
- **THEN** the same presets and the same selected preset appear

### Requirement: Presets menu contents

The shared menu SHALL list presets in persisted draggable order, with the first implicitly default and no default suffix/action. Selection SHALL use right-edge checks. Inline names SHALL use Apply/Cancel without widening the menu. Add preset and Reset to defaults SHALL follow separators. Saved presets SHALL offer Rename, Duplicate and Delete on right-click; protected Default SHALL offer only Duplicate.

#### Scenario: Saving custom values as a preset
- **WHEN** the person chooses Add preset and confirms a name
- **THEN** a copy of the selected preset is saved under that name and becomes the selected preset

#### Scenario: Applying a preset
- **WHEN** the person chooses another preset
- **THEN** it becomes the selected preset, Setup shows its skeleton provider, Transform, Display and Mesh show its values, and the previously selected preset keeps its own values

#### Scenario: Reset to defaults
- **WHEN** the person chooses Reset to defaults
- **THEN** the selected preset's Transform, Display and selected Mesh layer's settings return to their defaults while its skeleton provider and chosen Mesh layer stay

#### Scenario: Managing a preset
- **WHEN** the person right-clicks a saved preset and chooses Rename, Duplicate or Delete
- **THEN** that preset is renamed, copied under a new unique name or removed, without changing any other preset's values

#### Scenario: Keyboard ordering
- **WHEN** a person presses Alt+ArrowUp or Alt+ArrowDown on a preset row
- **THEN** the persisted order changes through revision protection without changing the selected preset

#### Scenario: Deleting the selected preset
- **WHEN** the person deletes the preset that is selected
- **THEN** the first remaining preset becomes the selected preset

### Requirement: Viewer grid opacity default

The Setup Grid opacity SHALL default to 0.1 when the person has not stored one; a stored value SHALL be kept.

#### Scenario: Grid opacity default
- **WHEN** the Hands page opens with no stored grid opacity
- **THEN** Setup shows Grid 0.1 and the viewer draws the grid at that opacity

### Requirement: Permanent Default preset

Hands SHALL always keep its base settings: the workspace's existing global skeleton provider, Transform, Display and Mesh values, which apply whenever no added preset is selected. Like Debug, the preset menu SHALL list only presets the person added; the base settings SHALL NOT be renamed, deleted or listed. Introducing presets SHALL NOT rewrite or move those existing values.

#### Scenario: Managing added presets
- **WHEN** the person renames, reorders or deletes an added preset
- **THEN** the change applies, a delete asks for confirmation, and deleting the selected preset returns to the base settings

#### Scenario: Existing workspace
- **WHEN** a workspace with saved Hands values is opened after this change
- **THEN** the base settings apply with nothing checked in the preset menu, showing exactly those values, and no file is rewritten by opening the page

#### Scenario: Default cannot be removed
- **WHEN** a rename or delete is requested for the base settings
- **THEN** it is refused and the base settings are unchanged

#### Scenario: No presets yet
- **WHEN** the person opens the preset menu before adding any preset
- **THEN** it offers only Add preset and Reset to defaults

### Requirement: Revision-safe workspace preset store

Named presets SHALL be stored in the selected workspace with a stable identifier per preset, bounded size, validated values and revision-checked atomic saves. An invalid store SHALL be reported and SHALL NOT be reset or overwritten automatically. Each preset SHALL hold its own skeleton provider choice; a preset without one SHALL follow the existing initial-default rule. Provider calibration SHALL NOT be part of a preset.

#### Scenario: Rename keeps references
- **WHEN** a preset that apps use is renamed
- **THEN** those apps still resolve to it

#### Scenario: Two presets with different providers
- **WHEN** the person chooses another skeleton provider on Setup while a preset is selected
- **THEN** only that preset's provider changes and calibration of either provider is untouched

#### Scenario: Stale save
- **WHEN** a preset change is sent with a revision older than the stored one
- **THEN** it is refused as a conflict without overwriting the newer data

#### Scenario: Invalid store
- **WHEN** the preset store cannot be parsed or validated
- **THEN** Hands reports it, Default remains usable, and the file is left as it is

### Requirement: Preset edits reach only runs started with that preset

A running app SHALL keep the preset values it loaded at start. A saved edit to a preset SHALL be delivered live only to a run that started with that same preset. Deleting or renaming a preset SHALL NOT change a running app.

#### Scenario: Editing the running app's preset
- **WHEN** an app runs with a preset and the person edits that preset on the Hands page
- **THEN** the change is saved and delivered to the running app

#### Scenario: Editing another preset
- **WHEN** an app runs with one preset and the person edits a different preset
- **THEN** the change is saved without any delivery to the running app, and status does not claim live application

#### Scenario: Deleting the running app's preset
- **WHEN** the preset a running app started with is deleted
- **THEN** the app keeps running with the values it loaded and later preset edits do not reach it

### Requirement: Concise empty Mesh state

The Hands Mesh tab SHALL say exactly "No plugins installed." when no post-processing plugins are installed, without changing saved settings or provider selection.

#### Scenario: No installed mesh plugins
- **WHEN** the Mesh tab opens without installed post-processing plugins
- **THEN** its empty note reads "No plugins installed." and no installation or settings write is implied

### Requirement: Skeleton shininess

The hand appearance SHALL include a portable Skeleton shininess from 0 (matte) to 1 (glossy), default 0.9, saved with the other Display adjustments and applied live to running apps. It SHALL change only the skeleton material, scaling a built-in studio reflection owned by the hand material, and the native host SHALL accept it within the same 0..1 bounds.

#### Scenario: Matte and glossy
- **WHEN** shininess is 0 or 1
- **THEN** bones use roughness 1 minus shininess with joints softer than bones, so a matte skeleton reflects nothing and a glossy one shows a clear reflection in any app scene

#### Scenario: Adjusting shininess
- **WHEN** the person moves Skeleton shininess on the Display tab
- **THEN** the skeleton in the preview and in running apps becomes glossier or more matte while its colours, opacity and sizes stay unchanged

#### Scenario: Default look
- **WHEN** a profile has no shininess override
- **THEN** joints keep roughness 0.5 and bones 0.1 as before, with the studio reflection at 0.9

### Requirement: Synthetic hands

The Hands provider list SHALL offer the built-in Synthetic hands beside installed trackers. Started from the Hands page, it SHALL show two hands held still in an open pose without opening any device, so the person can adjust Display settings against them. The built-in simulated input SHALL keep its scripted motion by default and hold still only when asked.

#### Scenario: Adjusting the look with synthetic hands
- **WHEN** the person chooses Synthetic hands and presses Start on the Hands page
- **THEN** two still hands appear in the viewport and Display changes apply to them immediately

### Requirement: Viewport starts uncluttered

The Hands viewport SHALL show the grid and axes by default; the monitor frame and the test object SHALL start hidden until turned on from View.

#### Scenario: Opening Hands
- **WHEN** the person opens the Hands page
- **THEN** the viewport shows the grid and axes only

### Requirement: Synthetic hand animations

Synthetic hands SHALL offer built-in looping clips authored in the core, with no external motion data: Still, Wave, Pinch, Grab, Point and tap, Count and the original Circle. The Hands page SHALL show an Animation choice only while Synthetic hands is the provider, remember it per browser, send it with Start, and restart a running synthetic session when it changes. The server SHALL refuse an unknown clip.

#### Scenario: Choosing a clip
- **WHEN** the person selects Wave with Synthetic hands running
- **THEN** the session restarts and both hands wave in front of the panel

### Requirement: Mesh prerequisite package progress

While a post-processing plugin's Python packages install from their index, the install dialog SHALL show progress in bytes against the declared size of the package set, never reaching 100% before the install finishes, so a large single package does not appear stuck.

#### Scenario: GPU runtime install
- **WHEN** the GPU runtime's multi-gigabyte package downloads
- **THEN** the packages line shows growing megabytes of the total instead of 0 of 1

### Requirement: Post-processing activity in the viewport

While the selected post-processing layer is preparing, starting or has failed, the Hands viewport's Display box SHALL show its state (such as Preparing and its percentage) as a small badge after the layer's name, visible on every tab, and hide it once the layer runs, is off or only needs Install. The viewport's Display choice SHALL hide a running mesh layer even while it keeps producing surfaces.

#### Scenario: Preparing while on another tab
- **WHEN** SOMA hand mesh is preparing and the person switches to the Display tab
- **THEN** the Display box shows Preparing with its percentage after SOMA hand mesh

#### Scenario: Mesh unchecked in Display
- **WHEN** a mesh layer is running and its Display checkbox is cleared
- **THEN** the mesh disappears from the viewport and stays hidden while frames arrive

### Requirement: Grouped Display box

The viewport's Display box SHALL group its choices under Skeleton, showing the selected skeleton provider's name, and Hand mesh, showing the active mesh layer by its short name (its label without a trailing Hand mesh, such as SOMA or MANO) followed by the layer's state badge, whose space is always reserved so the box keeps one width as states come and go; the full layer name SHALL remain in the hover text.

#### Scenario: A tracker with SOMA
- **WHEN** a tracker is the provider and SOMA hand mesh is the active layer
- **THEN** Display shows SKELETON with the tracker's name and HAND MESH with SOMA

### Requirement: Display rows carry their states

Each Display row SHALL be a shaded band across the card with its state badge at the right edge: the skeleton row shows tracking (Running in green while hands are tracked, No hands in grey, Waiting, Stalled or Dropped in yellow) while a session runs, and the mesh row always shows its layer state (Running in green, Ready in grey, Preparing or Starting in yellow, Failed in red). The layer card SHALL show Ready in grey as well.

#### Scenario: Session running without hands in view
- **WHEN** a Hands session runs and no hands are seen while SOMA is ready
- **THEN** the run control reads Running, the skeleton row shows No hands and the mesh row shows Ready in grey

### Requirement: Compact collapsed Display box

Collapsing the Display box SHALL keep its title row and its checkboxes with their names, without group headings, state badges, row bands or a count, so the person can still toggle what is drawn.

#### Scenario: Collapsed Display
- **WHEN** the person collapses Display
- **THEN** it shows the skeleton and mesh checkboxes with their names only, and expanding restores the headings and badges

### Requirement: Existing-style correction layer controls

Hands SHALL expose Off or an available correction using the existing single-choice layer picker, layer card, on/off switch, remove action and declared setting controls before mesh. Saves SHALL be quiet and immediate on finished edits. Failure SHALL use existing inline state and Retry, not a new message/control type. No timeout, smoothing-mode, stage-order or fallback tuning controls SHALL be added.

#### Scenario: Add or disable a correction
- **WHEN** the person picks a correction or switches its layer off
- **THEN** only that preset's correction choice changes, its settings remain saved and unfinished source/adjustment edits remain untouched

#### Scenario: Experimental choice
- **WHEN** the correction picker lists the built-in capture-only refiner
- **THEN** the label clearly identifies it as experimental and it is not automatically enabled

#### Scenario: Failed corrector
- **WHEN** repeated execution failures latch a correction off
- **THEN** the existing-style layer state identifies failure and offers explicit Retry while raw skeleton input continues

### Requirement: Presets include independent correction state

Preset add/duplicate/select/reset operations SHALL include correction selection, enabled state and per-module settings alongside existing values. Reset SHALL restore declared correction settings without changing its selected identity, the skeleton source or the independent mesh layer. A running app SHALL remain bound to its launch preset; the Hands session SHALL follow its editor's applied preset.

#### Scenario: Duplicate and edit
- **WHEN** a preset with correction is duplicated and the copy is edited
- **THEN** the original preset and consumers bound to it retain their own correction values

#### Scenario: Reset current preset
- **WHEN** Reset to defaults is chosen
- **THEN** declared correction settings return to defaults while selected correction, source and mesh identities remain intact
