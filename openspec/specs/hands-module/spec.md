# hands-module Specification

## Purpose

Provides a stable Hands configuration surface centred on the selected skeleton source, independently of optional synthetic or acquisition diagnostics.

## Requirements

### Requirement: Core-owned Hands surface

Hands SHALL remain accessible without optional input/tool plugins or compiled viewers at its sole page /hands/, titled Hands, with the 3D viewer, existing side-panel tabs and Start/status from first paint. Its sidebar SHALL have no recording section. Selected compatible plugins MAY contribute global header/console controls. Old diagnostic and /hand-tracking/ routes SHALL remain not found without redirects or a second diagnostic page.

#### Scenario: Diagnostic plugin absent
- **WHEN** the user opens Hands without the optional hand tools plugin or checked tool build
- **THEN** the core layout, provider picker and available core controls still open without recording placeholders

#### Scenario: Diagnostic installed
- **WHEN** the optional legacy recording implementation is available
- **THEN** Hands still exposes no legacy recording UI or second diagnostic page, while retained recorder code and stored data remain intact
- **AND** a separately selected compatible recorder plugin may contribute only its global header and console UI

#### Scenario: Old route requested
- **WHEN** a client requests `/hands-diagnostics`, `/hands-diagnostics/`, `/hand-tracking`, `/hand-tracking/` or their children
- **THEN** the panel returns its normal not-found response with no redirect or old page startup

#### Scenario: Reload keeps the selected tab
- **WHEN** the page reloads or the panel restarts
- **THEN** the previously selected tab shows from the first paint and Start appears disabled, never hidden, until live controls load
- **AND** a remembered Log tab, which no longer exists, opens the first tab instead

### Requirement: Minimal provider picker with availability

Hands SHALL keep Start/Stop and session status in the header and the autosaving Skeleton provider in Setup, listing only workspace-installed trackers. Selection SHALL save silently, retain missing identities and offer inline retry. Acquisition SHALL keep its launch source until Stop. Diagnostics SHALL use console Logs under Hands, without viewer centre text, Save/Reload, sidebar recorder UI or generated substitutes; plugin header/console controls remain separate.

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
- **THEN** the hand view stays idle and Start stays disabled with the concrete reason in the console's Logs under Hands, without starting a full host or fabricating provider frames

#### Scenario: Explicit live delivery replaces page-only idle
- **WHEN** the person starts the saved selected provider and valid session frames arrive
- **THEN** the viewport shows those actual hands through the shared SDK adapter
- **AND** before Start it shows no hand and no centre text or cached app history

#### Scenario: Non-live data is not provider input
- **WHEN** calibration data or retained legacy replay is available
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

Hands SHALL keep Transform and Display tabs with a shared presets menu. Valid finished edits, slider drags and resets SHALL apply without an Apply button, persisting into the selected preset while idle and using volatile overrides while controlling an app. Validation, coalescing and exact untouched values SHALL remain intact.

#### Scenario: Reset one group
- **WHEN** Reset to defaults is chosen from the idle presets menu
- **THEN** geometry returns to offset zero and size one and saves immediately without changing the source or provider calibration

#### Scenario: Appearance reset
- **WHEN** Reset to defaults is chosen from the idle presets menu
- **THEN** standard drawing and geometry defaults save together while the source stays unchanged

#### Scenario: Drag without Apply
- **WHEN** a slider is dragged or a color preview changes
- **THEN** values apply during the drag, with at most one save in flight ending on the latest value and no Apply action
- **AND** a managed run writes only its override, not a saved preset

#### Scenario: Committed field and switch
- **WHEN** a valid number is committed or a switch toggled
- **THEN** the finished change saves to the active editor and delivers once, retaining validation and exact untouched linear colors

#### Scenario: Choosing a preset
- **WHEN** the person chooses a preset while idle and changes a value
- **THEN** only that selected preset changes and stays checked

#### Scenario: Selection changes during a save
- **WHEN** idle selection changes during a pending save
- **THEN** the save stays bound to its original preset and cannot be redirected into a later run

### Requirement: Honest Apply delivery status

Valid adjustments SHALL persist into the selected preset while idle, or update only the managed run's volatile override while driving an app. Both modes SHALL retain validation, revision discipline, ordered run-bound acknowledgement, geometry cleanup and retry safety. Disk writes and HTTP responses alone SHALL NOT imply application. Success SHALL remain quiet, failures recoverable through existing feedback, and navigation passive.

#### Scenario: No running app
- **WHEN** adjustments are committed without a managed run
- **THEN** they save silently for future launches without starting capture or showing a saved-for-next-launch line

#### Scenario: Running app disconnected
- **WHEN** the owning app cannot acknowledge a runtime adjustment
- **THEN** Hands reports a delivery failure and offers retry without requiring another edit, modifying saved presets or claiming successful application

#### Scenario: Unsaved source draft
- **WHEN** a provider save is pending or failed and an adjustment is committed
- **THEN** neither saved nor running acquisition source changes and the failed source intention remains recoverable

#### Scenario: Geometry is delivered
- **WHEN** committed changed geometry reaches the owning app
- **THEN** held interactions release without click and filters reset before the next adjusted frame
- **AND** appearance-only, drawing-only or equivalent geometry changes retain non-reset behavior

#### Scenario: Active live view
- **WHEN** an explicit standalone Hands session owns the view and an idle-editor adjustment saves
- **THEN** only that session applies and acknowledges its profile at a frame boundary, without idle preview polling taking ownership

#### Scenario: Notifications or responses arrive out of order
- **WHEN** own notifications race responses, revisions return to an old hash or an old poll completes after another save or retry
- **THEN** stale results cannot erase conflicts, revert the profile or report success for the wrong delivery

#### Scenario: Idle adjustment
- **WHEN** a valid adjustment is committed without a managed app
- **THEN** preset persistence and explicit-session delivery remain unchanged without starting capture

#### Scenario: Runtime adjustment
- **WHEN** a valid adjustment is committed while controlling the current app
- **THEN** only that run receives the change and failed delivery leaves saved presets unchanged

#### Scenario: Geometry and appearance
- **WHEN** geometry, appearance or drawing changes are delivered to a managed run
- **THEN** only changed geometry releases held interactions and resets filters, while appearance/drawing changes preserve acquisition and processing configuration generation

#### Scenario: Retired delivery response
- **WHEN** a delayed acknowledgement or failure belongs to an older envelope or retired run
- **THEN** it cannot replace newer feedback or affect a later run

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

Retained recorder implementations and compatibility readers for pose CSV, RGB, RGB-D and paired recordings SHALL remain intact but unmounted from Hands. Their original coordinates, timing and provenance SHALL remain unchanged. The new plugin's global header/console UI SHALL NOT mount those legacy tools or migrate, delete or rewrite their files.

#### Scenario: Existing CSV replay
- **WHEN** the Hands page gains compatible recorder plugin contributions
- **THEN** the existing CSV reader/replay implementation remains available in source without migration or relabelling of stored data, but Hands offers no legacy recording action

#### Scenario: Existing media replay
- **WHEN** recorder plugin contributions are added
- **THEN** RGB/depth and paired-media readers remain intact without requiring model re-inference or two-view fusion, and stored files remain untouched

### Requirement: New hand recording requires an actual session

Recording SHALL require actual session publications and a compatible versioned provenance contract, never fabricated provider frames. Hands SHALL NOT mount retained recorder UI, legacy tools or a recording-needs-session notice. A compatible new plugin MAY mount its global header/console controls with Record disabled until a separately delivered compatible capture backend and fresh valid data exist. Retained implementations and storage SHALL remain intact.

#### Scenario: No stream for recording
- **WHEN** Hands opens without a supported live recording producer
- **THEN** it shows no Record section, notice or pretend-working capture action and generates no replacement frames
- **AND** any compatible plugin's global Record control stays disabled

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

Mesh changes SHALL use the active editor's revision discipline independently of source and adjustment drafts: idle edits persist, app-run edits remain volatile. Supported processing contexts SHALL remain unchanged. Mesh SHALL omit its static supported-context footer and any reserved gap. Opening the tab SHALL start no capture, processing or installation; stage-order and bypass controls SHALL remain absent.

#### Scenario: Save independently
- **WHEN** mesh selection or settings change while source or adjustment drafts are unfinished
- **THEN** those drafts and running acquisition remain unchanged and only the active editor's mesh change and supported delivery are attempted

#### Scenario: Context limitation
- **WHEN** Mesh is displayed
- **THEN** Hands sessions, managed desktop runs and existing offline package targets retain their supported processing behavior while browser previews and published web builds remain excluded
- **AND** the page does not add a static context paragraph or placeholder to explain those unchanged limits

#### Scenario: Footer omitted
- **WHEN** Mesh is opened with an installed layer
- **THEN** only layer controls and actual status/recovery UI occupy layout space, without a supported-context footer or empty gap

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
- **THEN** tracking fps shows -- and old hands and holds remain cleared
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

An explicit Hands session SHALL feed copies of its final sampled pose to optional mesh and draw through shared SDK drawing and compensation. Admitted recorded hand tracks SHALL use that current mesh; idle navigation and legacy replay SHALL not create a live mesh consumer. Geometry, identity, source/timeline and settings retirement SHALL fence old output. Stop, stale/empty input, failure and disposal SHALL clear mesh.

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

#### Scenario: Recorded Pause and timeline replacement
- **WHEN** hand input pauses or switches source/timeline
- **THEN** paused sampled pose ages freeze while wall dispatch-age safety remains, and replaced fits/topology cannot draw even when hand IDs repeat

### Requirement: Viewer reference scene

View SHALL offer only Grid, Axes and Object, with no monitor overlay or resolution controls. Hands SHALL appear in physical screen-relative coordinates, independently of app Transform offsets. Orbit, pan and zoom SHALL remain unsmoothed; Reset SHALL restore the default workspace. Legacy monitor preferences SHALL be ignored without migrating or rewriting saved hand settings.

#### Scenario: Hands relative to the screen
- **WHEN** a Transform offset is set and a tracked hand is in front of the screen plane
- **THEN** the viewer draws its physical screen-relative position without applying the app Transform offset to that drawing

#### Scenario: Existing monitor preferences
- **WHEN** old resolution preferences or extra saved legacy metadata exist
- **THEN** the page and remaining viewer controls work without a monitor overlay or rewriting saved settings

#### Scenario: Reference controls
- **WHEN** View controls or camera gestures are used
- **THEN** Grid is the endless z-zero plane, Axes the bottom-left orientation widget and Object the central test object, with left-drag orbit, middle-drag pan and right-drag zoom

### Requirement: Hands log tab

Hands SHALL have no Log tab. Session start, running provider, diagnostics, failure and stop reasons SHALL be recorded by the panel, and lines only the page knows (mesh stream, mesh layer states, another page owning acquisition) SHALL be sent by the page, all as source Hands in the panel console's Logs, time-ordered, bounded and clearable.

#### Scenario: Provider lifecycle
- **WHEN** a session starts, runs and stops
- **THEN** the console's Logs show, under Hands, one starting, one running and one stopped line for that session

### Requirement: Resizable side panel

Hands and Debug SHALL share a 340-pixel default sidebar width independent of initial stacked layout measurements and retain independent saved widths, with the shared 270-pixel compact minimum. Hands tabs SHALL use labels when they fit, then gear, 3D-axes, eye and layers icons for Setup, Transform, Display and Layers. Only when icons cannot fit SHALL tabs overflow into the more menu, retaining the selected tab and accessible names.

#### Scenario: Narrow side panel
- **WHEN** the person drags the splitter until not every tab fits
- **THEN** labels first become icons, and only further narrowing moves tabs into the more menu; choosing one there selects it while preserving accessible names

#### Scenario: Icon identities
- **WHEN** Hands tabs switch from labels to icons
- **THEN** Setup uses a gear, Transform uses 3D axes, Display uses an eye and Layers uses stacked layers

#### Scenario: Compact tabs
- **WHEN** the sidebar narrows past the space needed by text labels
- **THEN** all four icons remain available without a more button until even the icons cannot fit

### Requirement: Viewer display menu

DISPLAY SHALL offer independent skeleton/mesh visibility and opaque mesh color/brightness. Managed apps SHALL receive acknowledged run-bound drawing overrides without changing profiles, browser preferences, acquisition, gestures or layer settings; idle preferences and scene controls SHALL stay browser-local. One Skeleton choice SHALL draw the final skeleton, and its Display tab heading switch SHALL be the same choice as the Display box's Skeleton checkbox.

#### Scenario: Hiding the skeleton
- **WHEN** Skeleton is unchecked, or its heading switch is turned Off, while a mesh runs
- **THEN** only mesh drawing remains in the viewer, saved joint/bone settings stay unchanged, the other control follows, and an owning managed app receives the same independent runtime visibility override

#### Scenario: Mesh hidden with skeleton visible
- **WHEN** the active mesh is unchecked while skeleton stays checked during a desktop run
- **THEN** the app hides mesh drawing while preserving skeleton drawing and input
- **AND** rechecking restores valid mesh drawing independently of skeleton visibility

#### Scenario: Fresh mesh after hiding
- **WHEN** new valid geometry arrives while runtime mesh visibility is off
- **THEN** it stays hidden and retired messages cannot undo current visibility

#### Scenario: Drawing and saved profile independence
- **WHEN** visibility, mesh color or brightness change while an app runs
- **THEN** saved portable profiles and browser drawing preferences stay unchanged and the override disappears when that app stops

#### Scenario: Raw comparison
- **WHEN** a skeleton layer card's Show: Input skeleton is checked
- **THEN** Hands also draws what that layer receives, the tracked frames for the first layer that is on and the first layer's output for the next, sampled at the same display moment as the final skeleton and without the pinch/grab indicator
- **AND** the input skeleton is drawn only in the viewer, is saved per browser and never in a preset, is greyed while its layer is Off, and never feeds interaction, gestures, mesh or apps

#### Scenario: Raw comparison unavailable
- **WHEN** the layer is Off, a frame is bypassed or its identity/configuration pairing is retired
- **THEN** no stale input/final pair is drawn

#### Scenario: Corrective colour
- **WHEN** the person picks a colour with a skeleton layer card's swatch
- **THEN** only that layer's skeleton joints and bones change colour in Hands, and the choice is remembered in this browser for that layer
- **AND** Smoothing defaults to orange and Constraints to violet, so no two layers share a colour

#### Scenario: Layers add no row
- **WHEN** Smoothing, Constraints or a mesh layer is added
- **THEN** the Display tab gains no checkbox or switch

#### Scenario: Mesh unchecked in Display
- **WHEN** a mesh layer is running and its Display checkbox is cleared
- **THEN** the mesh disappears from the viewport and stays hidden while frames arrive

### Requirement: Start explains why it cannot run

Start SHALL stay clickable when the only obstacle is the provider choice: no available skeleton provider is chosen, the chosen one is unavailable, or it is an app-only provider. Clicking Start then SHALL start nothing and SHALL show a warning toast in the bottom-right corner with the reason and an action that opens Setup. The toast SHALL close by itself once Start can run, and its close button SHALL sit in the top-right corner, level with the title.

#### Scenario: No provider chosen
- **WHEN** the person clicks Start without an available skeleton provider selected
- **THEN** no session starts, a toast says to choose an available skeleton provider and offers Open Setup, and it closes once a usable provider is chosen

### Requirement: Unified hands presets menu

Hands SHALL offer one presets menu from an outlined-sliders icon at the end of the side-panel tab bar on Setup, Transform, Display and Mesh only. Idle presets SHALL persist the skeleton provider and all Transform, Display and Mesh values in the selected workspace. Browser legacy presets SHALL import once while idle, never while an app owns the editor. During managed runs the control SHALL follow the run-bound preset contract.

#### Scenario: Where the presets menu shows
- **WHEN** side-panel tabs change while idle
- **THEN** the shared icon shows on Setup, Transform, Display and Mesh, the only side-panel tabs, and retains its Presets accessible label

#### Scenario: Older presets
- **WHEN** the idle page has legacy browser presets, including per-tab presets
- **THEN** they import once into workspace storage, use numbered suffixes for existing names and leave browser storage only after import

#### Scenario: Another browser
- **WHEN** idle Hands opens for the same workspace in another browser
- **THEN** the same stored presets and idle selected preset are available

#### Scenario: Browser import during a run
- **WHEN** legacy browser presets exist while a managed app owns Hands
- **THEN** import is deferred and no preset file is created or rewritten by opening the page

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

While a managed app runs, Hands SHALL edit a volatile override initialized from that app's launch snapshot, independently of the idle editor's selected preset. Adjustment and mesh edits SHALL target that run without writing presets or app settings. Stop or replacement SHALL discard overrides and restore the idle editor. Acquisition SHALL retain its launch source; saved preset changes SHALL NOT retarget a running app.

#### Scenario: Editing the running app's preset
- **WHEN** an app runs with a preset and the person edits its displayed Hands controls
- **THEN** only that app's volatile override changes and delivery targets the owning run without saving the preset

#### Scenario: Editing another preset
- **WHEN** an app runs with one preset while a different idle preset was selected, or a separate editor saves another preset
- **THEN** Hands controls remain bound to the app's launch snapshot and the saved other-preset edit does not reach that app or claim live application

#### Scenario: Deleting the running app's preset
- **WHEN** the preset used at launch is deleted or renamed by another writer
- **THEN** the app retains its launch snapshot and current run-only overrides, without being redirected to another preset or receiving later saved-preset edits

#### Scenario: Editor preset differs from the app
- **WHEN** an app starts while another preset was selected in the idle editor
- **THEN** every Hands tab reflects the app's launch profile and current runtime overrides without changing either saved preset

#### Scenario: Run stops or changes
- **WHEN** the app stops or a later app starts
- **THEN** retired overrides, unfinished drafts and old callbacks cannot save into idle state or affect the later run
- **AND** the next launch resolves its saved preset again

#### Scenario: Idle editor
- **WHEN** no managed app runs
- **THEN** existing preset persistence, revision handling, preview and explicit-session behavior remain available

### Requirement: Concise empty Mesh state

The Hands Layers tab SHALL say exactly "No plugins installed." when no correction modules or post-processing plugins are installed, without changing saved settings or provider selection.

#### Scenario: No installed mesh plugins
- **WHEN** the Layers tab opens without installed correction modules or post-processing plugins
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

Hands SHALL initially hide Grid, Axes and Object until selected from View, and SHALL say "View disabled." while nothing is drawn. There SHALL be no Monitor option. The viewport SHALL fit the window as the browser resizes.

#### Scenario: Opening Hands
- **WHEN** Hands opens
- **THEN** the viewport shows no Grid, Axes or Object until chosen from View

#### Scenario: Resizing the browser
- **WHEN** the browser window shrinks
- **THEN** the viewport shrinks with it and the Display widget at its bottom stays fully visible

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

The viewport's Display box SHALL list, with no group headings, Skeleton and then the active mesh layer by its short name (its label without a trailing Hand mesh, such as SOMA or MANO) followed by the layer's state badge, whose space is always reserved so the box keeps one width as states come and go; the full layer name SHALL remain in the hover text. The Skeleton row's hover text SHALL name the chain it draws, such as the tracker after Smoothing.

#### Scenario: A tracker with SOMA
- **WHEN** a tracker is the provider and SOMA hand mesh is the active layer
- **THEN** Display shows Skeleton and SOMA, with no headings

#### Scenario: Mesh prerequisite missing
- **WHEN** the mesh layer's prerequisite is not installed
- **THEN** its row is greyed and unchecked with the Prerequisite badge at its right

### Requirement: Display rows carry their states

Each Display row SHALL be a shaded band across the card with its state badge at the right edge: the skeleton row shows tracking (Running in green while hands are tracked, No hands in grey, Waiting, Stalled or Dropped in yellow) while a session runs, and the mesh row always shows its layer state (Running in green, Ready in grey, Preparing or Starting in yellow, Failed in red). The layer card SHALL show Ready in grey as well.

#### Scenario: Session running without hands in view
- **WHEN** a Hands session runs and no hands are seen while SOMA is ready
- **THEN** the run control reads Running, the skeleton row shows No hands and the mesh row shows Ready in grey

### Requirement: Compact collapsed Display box

Collapsing the Display box SHALL keep its title row and its checkboxes with their names, without state badges, row bands or a count, so the person can still toggle what is drawn.

#### Scenario: Collapsed Display
- **WHEN** the person collapses Display
- **THEN** it shows the Skeleton and mesh checkboxes with their names only, and expanding restores the badges

### Requirement: Run-bound preset control

While a managed app owns Hands, its preset control SHALL remain disabled and icon-only, with the exact idle icon markup and dimensions, no visible preset-name text and tooltip Locked while app runs. Its accessible name SHALL identify the launch preset and app. Tab positions SHALL remain stable across run boundaries, and no extra running-app header indicator SHALL appear.

#### Scenario: Preset control across run boundaries
- **WHEN** an app starts or stops while Hands stays open
- **THEN** icon markup, 28px control width and tab positions remain unchanged while disabled state, tooltip and accessible metadata follow the active run

#### Scenario: Default and named launch profiles
- **WHEN** a run uses either the base profile or a named preset
- **THEN** its selected identity remains available to assistive technology and the checked menu state without adding visible preset-name text

#### Scenario: Return to idle
- **WHEN** the owning app stops
- **THEN** the ordinary enabled icon control and Presets tooltip return without saving runtime overrides or unfinished drafts

### Requirement: Existing-style correction layer controls

Hands SHALL expose Off or an available correction using the existing single-choice layer picker, layer card, on/off switch, remove action and declared setting controls before mesh. Saves SHALL be quiet and immediate on finished edits. Failure SHALL use existing inline state and Retry, not a new message/control type. No timeout, smoothing-mode, stage-order or fallback tuning controls SHALL be added.

#### Scenario: Add or disable a correction
- **WHEN** the person picks a correction or switches its layer off
- **THEN** only the active editor's correction choice changes, persisted to its preset when idle or kept as a temporary override during a managed run
- **AND** unfinished source/adjustment edits remain untouched

#### Scenario: Experimental choice
- **WHEN** the correction picker lists the built-in capture-only refiner
- **THEN** the label clearly identifies it as experimental and it is not automatically enabled

#### Scenario: Failed corrector
- **WHEN** repeated execution failures latch a correction off
- **THEN** the existing-style layer state identifies failure and offers explicit Retry while raw skeleton input continues

### Requirement: Presets include independent correction state

Preset operations SHALL include correction selection, enabled state and module settings. Reset SHALL restore declared settings without changing correction, source or mesh identities. Managed apps SHALL start from their launch correction snapshot; subsequent edits SHALL remain run-only and be discarded on Stop without writing presets. Hands sessions SHALL follow their editor's applied preset.

#### Scenario: Duplicate and edit
- **WHEN** a preset with correction is duplicated and the copy is edited
- **THEN** the original preset and consumers bound to it retain their own correction values

#### Scenario: Reset current preset
- **WHEN** Reset to defaults is chosen
- **THEN** declared correction settings return to defaults while selected correction, source and mesh identities remain intact

### Requirement: View on another display

The fullscreen button SHALL open the 3D view fullscreen on the chosen display, by default the primary one. Its right-click menu SHALL list connected displays and an option to show only the 3D view in its own window there, leaving the panel in place. A menu item SHALL add or remove this site in Chrome's automatic-fullscreen policy, refreshing policy at once and confirming with a toast that can open Chrome's policy page.

#### Scenario: Only the 3D view on a second display
- **WHEN** the person chooses another display with only the 3D view
- **THEN** the view moves into a window covering that display without restarting, fills it on the first click or at once when the policy allows, and pressing the button again brings it back

#### Scenario: Allowing automatic fullscreen
- **WHEN** the person turns on the automatic-fullscreen item and accepts the elevation prompt
- **THEN** the site is added to the policy, Chrome reloads policy without a restart, and a toast says so with an Open Chrome policies action that opens the policy page in a new tab

#### Scenario: Policy change refused
- **WHEN** elevation is refused or the policy write fails
- **THEN** the policy stays as it was and an error toast explains the failure

### Requirement: Apps Hands dialog edits layers like the Hands page

The Hands dialog on the Apps page SHALL offer a Layers tab that is the same layer editor as the Hands page's Layers tab: one Add layer picker listing filters and hand meshes, a card per added layer with its settings, switch and remove control, and an empty note when no layer is added. Its changes SHALL apply to the app's preset, or to the running copy while the app runs, and save as they do on the Hands page.

#### Scenario: Preset without layers
- **WHEN** the dialog's Layers tab is opened for a preset that has no layer
- **THEN** it shows the Add layer picker and the note that there are no layers yet

#### Scenario: Layer added in the dialog
- **WHEN** a filter or hand mesh is picked from Add layer in the dialog
- **THEN** its card appears, the choice is saved to that preset, and the Hands page shows the same layer for it

#### Scenario: Layer removed in the dialog
- **WHEN** a layer's remove control is used in the dialog
- **THEN** the card goes away, the removal is saved, and the dialog's Display row no longer offers that layer

### Requirement: Current-session hands-only replay target

Only an authenticated explicitly running standalone Hands consumer that acknowledges replay support SHALL register hands-kind eligibility. Recorded input SHALL enter before current correction/geometry/filter/interaction/mesh without legacy replay mode or captured profile authority. Current view, settings and acquisition SHALL remain. Idle or managed-owned Hands SHALL NOT register another target or start hardware.

#### Scenario: Current settings differ from capture
- **WHEN** a v3 hand track or supported v2 clip is played in the running standalone session
- **THEN** its current correction/filter/geometry/view apply once and no recorded preset replaces them

#### Scenario: No standalone owner
- **WHEN** Hands is idle, controlled by a managed app or its owning document lacks support
- **THEN** this adapter offers no target and Play cannot start a second acquisition or impersonate the managed app

#### Scenario: Control during paused rendering
- **WHEN** the renderer is paused while an adoption/reset/release command arrives
- **THEN** the serialized consumer handles it with exact current ACKs independently of animation frames

### Requirement: Causal hand reconstruction and paused display

Hand capture/sample/support/interaction time SHALL follow shared replay time; wall safety deadlines SHALL remain independent. Seek SHALL use the accepted causal one-second prefix, at most 2,000 observations/five wall seconds, suppressing historical actions/drawing/mesh. Pause SHALL freeze drawn hand/hold without new inference or aging. This approximation SHALL NOT define digital state reconstruction or app rewind.

#### Scenario: Seek preview before In or inside a gap
- **WHEN** a reset to position P needs causal hand history
- **THEN** only available events from max(0,P-1000ms) to P initialize processing, including before In when needed, with no future pose or unsupported stale hold

#### Scenario: Confirmed clock with stopped rendering
- **WHEN** drawing stops but replay is active or a remote Pause is being acknowledged
- **THEN** SDK aging/sampling follows confirmed common-clock positions outside RAF, never a speculative second clock past Pause, and repeated frozen positions do not infer new input

#### Scenario: Warm-up limit exceeded
- **WHEN** count or wall allowance is exceeded
- **THEN** seek fails visibly rather than truncating history or claiming full-history equivalence

#### Scenario: Minute-long Pause and exact comparison
- **WHEN** replay pauses or an exact comparison is needed
- **THEN** input time/pose/hold stay frozen during Pause, and exact comparison plays In/Out continuously rather than treating seek as exact app-state reconstruction

### Requirement: Visible contact re-arming after discontinuity

Hand adoption, seek/range reset and live return SHALL initialize per-hand/per-target activation barriers. Pinch/grab SHALL need visible neutral then closing; volume SHALL need full visible exit then eligible re-entry; poke SHALL need front-side retraction against the unshifted physical surface then approach. Warm-up, stale/missing/repeated samples and elapsed wall time SHALL NOT arm contacts or generate activation.

#### Scenario: First visible open hand already overlaps volume
- **WHEN** enough points initially overlap while pinch/grab are false
- **THEN** no start/press/click occurs until later visible full exit beyond release hysteresis and subsequent eligible re-entry

#### Scenario: Penetrating or modal poke
- **WHEN** the first pose touches, penetrates or starts behind a modal sheet
- **THEN** only later visible front-side retraction and approach re-arms, never lateral escape or a shifted modal surface alone

#### Scenario: Hidden history and reused identity
- **WHEN** warm-up was neutral, tracking briefly vanishes, one capture repeats or a numeric hand ID is reused
- **THEN** no old armed state transfers and a later valid visible observation must establish each hand/target's evidence

#### Scenario: Missing or held measurement evidence
- **WHEN** an apparent exit, neutral gesture or re-entry has missing, unsupported or stale relevant joint observations
- **THEN** it cannot re-arm or activate, including after an earlier valid exit; later measured visible evidence remains eligible without changing unrelated ordinary-live policy

#### Scenario: Later ordinary interaction
- **WHEN** valid visible re-arm evidence precedes an eligible later capture
- **THEN** normal mapped thresholds, hysteresis, modal behavior and eventual release/click work without permanent contact suppression or pose mutation

### Requirement: Operation snapshots resolve an applicable Hands reference

An app preset SHALL reference one record in the retained Hands library, not copy its parameters. Admission SHALL resolve the applicable reference to its stable identity, library revision, applicable profile, provider and post-processing choices. Resolving or rechecking the snapshot SHALL NOT write Hands settings, choose another provider or start acquisition.

#### Scenario: Explicit reference and distinct idle editor selection
- **WHEN** an app selects one named Hands preset and the standalone editor has another selected
- **THEN** admission uses the explicit preset, never the editor's choice, and later edits to either record cannot change the accepted operation

#### Scenario: Missing explicit choice versus no choice
- **WHEN** an explicit applicable reference is deleted, or its nominated provider becomes unavailable
- **THEN** no other profile or tracker is substituted; an unset reference instead follows the normal applicable default before admission

#### Scenario: Target processing boundary
- **WHEN** a managed Preview, Headset publication or hosted delivery consumes applicable Hands settings
- **THEN** web output is skeleton-only and Headset uses its declared headset input policy; native delivery freezes only checked redistributable runtime content and preserves CPU, prerequisite, correction-omission and leak gates

#### Scenario: Existing live ownership
- **WHEN** a managed Launcher opens an authorized child, the child is launched directly later, or a separately packaged child opens offline
- **THEN** the managed child inherits the Launcher's run-bound Hands state only through existing authorization, direct Run uses the child's own settings, and the offline child uses its own embedded snapshot

### Requirement: Applicable app settings keep the Hands preset dropdown

When Hands applies, Settings SHALL expose the existing Hands preset dropdown on Run, Publish and Build. It SHALL reference the standalone workspace library by stable ID, retain its existing applicable status and run lock, and SHALL NOT copy profile parameters into a Run preset or add inline editing.

#### Scenario: Choose a Hands preset
- **WHEN** an idle app on a compatible platform selects a named Hands preset
- **THEN** the list follows the Hands library order, the working settings update their reference and the source Hands preset is not changed

#### Scenario: Run or unsupported platform
- **WHEN** the app runs with a Hands preset or switches to a platform for which its Hands configuration does not apply
- **THEN** the dropdown is locked for the running owner or absent on the unsupported platform, respectively
- **AND** standalone Hands preset management and session ownership do not change

### Requirement: Smoothing settings adjust live

The Smoothing layer card SHALL show the engine's six declared settings (steadiness, responsiveness, prediction, bone length lock, palm rigidity, outlier rejection) and, beside them, Tracker noise, drawn jitter and lag readouts. A finished edit SHALL redraw the corrected skeleton within half a second without resetting tracked hands or learned lengths. Edits SHALL save to the current Hands preset when idle and stay run-only during a managed app run.

#### Scenario: Dragging a slider while hands are tracked
- **WHEN** the person drags a setting while a hand is tracked
- **THEN** the corrected skeleton changes within 0.5 s and the hand is not re-learned or briefly drawn raw

#### Scenario: Managed run
- **WHEN** a setting is edited while a managed app runs
- **THEN** the running app's correction changes and the saved preset stays unchanged

#### Scenario: Readouts while tracking
- **WHEN** a hand is tracked
- **THEN** the card shows millimetre readings of tracker noise, drawn jitter and lag, and dashes otherwise

### Requirement: Hands post-processing layers

The Layers tab SHALL follow Display and offer one Add layer picker with a Skeleton group (Smoothing, Constraints), a separator, then a Hand mesh group of installed post-processing plugins. A pick SHALL go to its own section and show as a card under a Skeleton or Hand mesh heading, named by the layer alone, with settings, a status badge before any Install, an on/off switch and a remove action. An added skeleton layer SHALL be greyed in the picker.

#### Scenario: Skeleton layers beside each other
- **WHEN** Smoothing is added and Constraints is picked
- **THEN** Constraints is added as a second card, at most one per place

#### Scenario: One hand mesh layer
- **WHEN** a hand mesh layer is chosen, whether or not any skeleton layer is selected
- **THEN** only one hand mesh layer runs at a time, and the picker and the card name plugins without repeating "hand mesh"

#### Scenario: Card status
- **WHEN** a layer's card is shown
- **THEN** it carries a live status badge, such as Prerequisite, Starting or Running, before any Install or Retry action, then its on/off switch and remove action

#### Scenario: Headings
- **WHEN** skeleton and hand mesh layers are added
- **THEN** their cards show under a Skeleton heading and then a Hand mesh heading, and a heading without a card is hidden

#### Scenario: Missing runtime
- **WHEN** a chosen layer has no installed runtime
- **THEN** it stays selectable and shows Install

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
- **AND** progress follows one core contract for every plugin: the title reads Installing and counts the steps the plugin's plan declares after it, such as Installing (2/3), never backwards and never past the total, and the line below names only the plugin and its current step, such as MANO: download…; a plan without declared steps shows Installing with no counter, and no title shows a time or a percentage
- **AND** the finished window reads Installed, a failed one Install failed and a cancelled one Cancelled

#### Scenario: One picker for both layer kinds
- **WHEN** the person opens Add layer with correction modules and mesh plugins installed
- **THEN** the list shows Skeleton with Smoothing and Constraints, a separator, then Hand mesh with MANO and SOMA, and the button keeps reading Add layer

#### Scenario: Both skeleton layers
- **WHEN** the person adds Smoothing and then Constraints
- **THEN** both cards show in the order added, both entries are greyed in the picker, and removing one card keeps the other and makes its picker entry available again

#### Scenario: No layer added
- **WHEN** plugins are installed but no layer is added
- **THEN** the tab shows "No layers yet." under the picker and no empty section space

#### Scenario: Smoothing card
- **WHEN** Smoothing or Constraints is added
- **THEN** its card matches the mesh card layout, with its title wrapping under narrow widths, its colour swatch in the header just before the switch with no Color title, and the remove action after the switch

#### Scenario: Apps Hands dialog
- **WHEN** the person opens the Layers tab in an app's Hands dialog
- **THEN** it offers the same picker, headings, cards, reordering, collapsing and removal for that app's preset

### Requirement: Constraints layer card

The Add layer picker SHALL offer Constraints in its Skeleton group, and its card SHALL show six settings: Finger hinge, Joint limits, Spread limit, DIP follows PIP, Thumb hinges and Fingertip hold. A finished edit SHALL apply to the running layer without resetting tracked hands.

#### Scenario: Constraints in the picker
- **WHEN** the person opens Add layer on the Layers tab
- **THEN** Constraints is offered and picking it adds a card with the six settings at their defaults: Finger hinge 1, Joint limits on, Spread limit 20 degrees, DIP follows PIP 0.3, Thumb hinges on and Fingertip hold 1

### Requirement: Smoothing settings version 2

A saved Smoothing choice at settings version 1 SHALL open without its Finger hinge value and with every other value intact, and then migrate on to the current version.

#### Scenario: Preset saved before Finger hinge moved
- **WHEN** a preset selects Smoothing at settings version 1 with a Finger hinge value
- **THEN** the page shows Smoothing at the current version with its other saved values and no Finger hinge

### Requirement: Hands page is drawn by React components

The Hands page SHALL be one React root drawn from the design-system primitives and composites, with the DOM ids, classes and data attributes the controllers and tests read kept. Controllers SHALL publish models into the page's store and receive changes through its callbacks, and the page's React files SHALL NOT read nodes out of the document.

#### Scenario: First paint

- **WHEN** a person opens the Hands page
- **THEN** the header, the run control, the Setup form and the four tabs (Setup, Transform, Display, Layers) are on the page before the page script runs, with the same ids as before

#### Scenario: Controls stay native

- **WHEN** a controller or a test reads an adjustment number or a range
- **THEN** it finds the same native input, drawn finished by the design-system number field

#### Scenario: Dropdowns carry a value

- **WHEN** a controller or a test reads the provider, animation, view or object dropdown
- **THEN** it finds a hidden input with the dropdown's value, a `change` event when the person picks, and the choices in the owner's `data-options`

#### Scenario: The page reads no document nodes

- **WHEN** the page's React files in `ui/features/hands/` (`.ts` and `.tsx`) are read
- **THEN** none calls `document.querySelector` or `document.getElementById` outside the boot file, and none draws once with `drawInto`

### Requirement: Display choices follow the page's state

The Display widget over the 3D view and the Display tab's switches SHALL be drawn from one model that the page publishes, and a checkbox SHALL show a choice as on only while its layer can draw.

#### Scenario: A layer cannot draw

- **WHEN** a mesh layer's prerequisites are missing
- **THEN** its Display choice is disabled and unchecked in both places, with the hint to install them in the Layers tab

#### Scenario: A filter is on

- **WHEN** a filter layer is selected
- **THEN** the provider's skeleton is the uncorrected row and the filter adds its own row under its name

### Requirement: Tabs that do not fit move to a menu

The tab strip SHALL show the tabs that fit and list the rest in a More tabs menu that opens on its button, closes on Escape or an outside press, and moves focus with the arrow keys.

#### Scenario: A narrow side panel

- **WHEN** the side panel is too narrow for every tab
- **THEN** the tabs that do not fit appear in the More tabs menu and selecting one shows its panel

### Requirement: Side panel in fullscreen

In fullscreen the Hands page SHALL show a sidebar button at the top right of the view that shows or hides the side panel. The panel SHALL be hidden on every entry to fullscreen. When shown, it SHALL float over the right edge of the view as a panel, below the top-right buttons and as tall as its content, without narrowing the view or covering the whole side, and its controls and menus SHALL work without leaving fullscreen. Outside fullscreen the button SHALL be hidden.

#### Scenario: Entering fullscreen

- **WHEN** the person enters fullscreen on the Hands page
- **THEN** the 3D view fills the screen, the side panel is hidden and the sidebar button labelled Show sidebar is immediately before the fullscreen button in the top-right controls

#### Scenario: Showing the side panel

- **WHEN** the person presses the sidebar button in fullscreen
- **THEN** the side panel floats over the right edge of the view, the view stays full screen, the button reads Hide sidebar, and a setting chosen in the panel applies while fullscreen stays

#### Scenario: Hiding the side panel

- **WHEN** the person presses the sidebar button again
- **THEN** the side panel hides and the view stays full screen

#### Scenario: Leaving and entering again

- **WHEN** the person leaves fullscreen with the panel open and later enters it again
- **THEN** the page shows the panel as before fullscreen with no sidebar button, and the new fullscreen starts with the panel hidden

### Requirement: Display lists each skeleton layer and Joint axes is in the Constraints card

While a skeleton layer is enabled, Display SHALL list the provider's skeleton, then one row per enabled skeleton layer in run order, the last being the final skeleton; the first layer's row SHALL be off by default and preview-only. Joint axes SHALL be a Show checkbox in the Constraints card, not in Display, enabled while Constraints is the last enabled layer, drawing each joint's frame as short axes in the preview only, never reaching apps, recordings or presets.

#### Scenario: Both layers on
- **WHEN** Smoothing and then Constraints are both enabled
- **THEN** Display lists the provider's skeleton, Smoothing and Constraints, and the Constraints card's Joint axes is enabled

#### Scenario: First layer's own skeleton
- **WHEN** both layers are enabled and the person checks the first layer's row
- **THEN** the preview also draws that layer's own skeleton in its colour beside the final one, and apps keep receiving only the final skeleton

#### Scenario: Constraints first
- **WHEN** Constraints runs before Smoothing
- **THEN** Display lists Constraints, then Smoothing, and Joint axes is disabled in the Constraints card

#### Scenario: Constraints removed
- **WHEN** the Constraints card is removed
- **THEN** Display lists only the provider's skeleton and Smoothing

#### Scenario: Joint axes in the preview
- **WHEN** the person checks Joint axes in the Constraints card while a hand is tracked
- **THEN** each of the hand's joints shows three short coloured axes in the preview, and an app running at the same time receives the same joints without them

#### Scenario: Apps Hands dialog
- **WHEN** the person opens the Constraints card in an app's Hands dialog
- **THEN** it shows no Show row, because the dialog has no preview

### Requirement: Side panel fades when idle in fullscreen

While shown in fullscreen, the side panel SHALL fade out with the view's other controls after the same idle time and with the same fade, and SHALL return on mouse or key input anywhere in fullscreen. It SHALL stay while the pointer rests on it, while one of its text fields has focus, or while a menu or picker is open. Fading SHALL keep the panel's shown or hidden choice.

#### Scenario: Resting mouse

- **WHEN** the side panel is shown in fullscreen and the mouse rests over the view for the idle time
- **THEN** the panel fades out with the toolbar, run control and Display card, and clicks there reach the view

#### Scenario: Moving the mouse again

- **WHEN** the person moves the mouse or presses a key after the panel faded
- **THEN** the panel returns with the other controls and still reads as shown

#### Scenario: Pointer on the panel

- **WHEN** the pointer rests on the side panel for longer than the idle time
- **THEN** the panel and the other controls stay

#### Scenario: Field with focus or open menu

- **WHEN** one of the panel's text fields has focus, or one of its menus or pickers is open, and the mouse rests over the view
- **THEN** the panel and the other controls stay until the field loses focus or the menu closes

### Requirement: Skeleton card order and collapsing cards

Skeleton cards SHALL stand in run order, and dragging one by its grip, or moving it with the grip's Up and Down keys, SHALL save the new run order in the preset. Visible reorder grips SHALL sit at the top center of their cards, level with the header row, without shifting the chevrons or titles horizontally. Every layer card SHALL collapse to its header, which keeps its status, switch and remove action, and SHALL stay collapsed for that layer across reloads and in every app's Hands dialog.

#### Scenario: Drag to reorder
- **WHEN** both skeleton cards show and the person drags Constraints by its grip above Smoothing
- **THEN** Constraints' card comes first, the preset saves Constraints then Smoothing, and the run applies Constraints first

#### Scenario: Reorder grip alignment
- **WHEN** more than one skeleton layer makes a grip available
- **THEN** each grip sits at its card's top center, level with the title, color, switch and remove action, and the chevrons and titles align with the layers that have no grip

#### Scenario: Layer title
- **WHEN** the Layers tab shows a layer card
- **THEN** its title is uppercase, semibold and muted like a Debug widget title, and a title too long for its row ends with an ellipsis before the grip

#### Scenario: Grip keys
- **WHEN** the person focuses a skeleton card's grip and presses Up or Down
- **THEN** the card moves one place, the new order is saved and the grip keeps the focus

#### Scenario: One skeleton card
- **WHEN** only one skeleton card shows
- **THEN** it has no grip

#### Scenario: Refused reorder
- **WHEN** saving a new order is refused
- **THEN** the cards go back to the saved order and the reason is shown

#### Scenario: Collapse a card
- **WHEN** the person presses a card's chevron
- **THEN** its settings hide, its header stays with the status, switch and remove action, and the other cards stay as they were

#### Scenario: Collapsed card remembered
- **WHEN** the page reloads or an app's Hands dialog shows the same layer
- **THEN** that layer's card is collapsed or expanded as it was left

### Requirement: Display card beside a tall side panel in fullscreen

In fullscreen, while the shown side panel reaches down to the Display card's bottom-right corner, the Display card SHALL sit to the left of the panel on the same bottom line, with the gap the panel keeps from the screen edge, so the panel never covers it. When the panel is shorter or hidden, or fullscreen ends, the card SHALL return to its corner.

#### Scenario: Full-height panel
- **WHEN** the side panel shown in fullscreen grows to the full height of the screen
- **THEN** the Display card sits to the left of the panel, level with its bottom, and nothing covers it

#### Scenario: Short panel
- **WHEN** the side panel shown in fullscreen ends above the Display card
- **THEN** the Display card stays in the view's bottom-right corner below the panel

#### Scenario: Hiding the panel or leaving fullscreen
- **WHEN** the person hides the full-height side panel or leaves fullscreen with it shown
- **THEN** the Display card returns to the view's bottom-right corner

### Requirement: Hands dialog waits for presets

The Presets icon in an app's Hands dialog SHALL be disabled during the first preset list request. Once the list loads, the icon SHALL open the preset menu when the app is idle. Preset management SHALL remain locked while the app runs.

#### Scenario: Open presets after a slow load
- **WHEN** a person presses Presets while the Hands dialog waits for the first list
- **THEN** the disabled icon does not open a loading menu
- **AND** after the list arrives, the next press opens the loaded menu if the app is idle

#### Scenario: Initial request fails
- **WHEN** the first list request fails while the app is idle
- **THEN** the Presets icon permits access to Retry rather than leaving the menu inaccessible

### Requirement: Layer card headers match Debug widget headers

A layer card's header SHALL keep its title, grip, color, switch and remove action on one row, as a Debug widget keeps its title, grip and remove action. The title SHALL read like a Debug widget title: uppercase, semibold, small and muted. A title too long for its row SHALL end with an ellipsis before the grip, and a state badge or Install SHALL take the row below while the grip shows.

#### Scenario: One row
- **WHEN** the Layers tab shows two skeleton cards
- **THEN** each card's chevron, title, grip, color, switch and remove action share one row, with the grip at the card's center

#### Scenario: Layer title
- **WHEN** the Layers tab shows a layer card
- **THEN** its title is uppercase, semibold and muted like a Debug widget title

#### Scenario: Long title
- **WHEN** a skeleton layer's name is too long for its row
- **THEN** the title ends with an ellipsis before the grip and nothing overlaps

### Requirement: Smoothing settings version 3

A saved Smoothing choice at settings version 2 SHALL open at version 3 with Steadiness of 1.5 over the mean of its palm and finger cutoffs, Prediction as 100% for any positive milliseconds (as it predicted to the display time before) and 0% for 0, and every other value intact.

#### Scenario: Preset saved with Prediction in milliseconds
- **WHEN** a preset selects Smoothing at settings version 2 with a prediction of 20 ms
- **THEN** the page shows Smoothing at version 3 with Prediction 100%

### Requirement: Smoothing predicts from an estimated velocity

Smoothing SHALL estimate each hand's palm pose and velocity and its finger directions at each pose's capture time, with measurement noise that grows with the hand's speed and outlier rejection by innovation. A draw SHALL carry the estimate to its sample time from its capture to the draw and on by Prediction's share of the display lead, limited by the estimate's uncertainty and never shorter than the late-pose window for a moving hand. Meshes SHALL read only the chain's final skeleton.

#### Scenario: Replay of a recorded wrist
- **WHEN** the recorded wrist timelines of the PC's check run through Smoothing at Prediction 100%
- **THEN** the moving drawn wrist's jitter is at most 3.8 mm with the next-refresh present and 5.4 mm with the default present, and its lag is within 1 mm of the shipped page filter's

### Requirement: Layer card controls

A layer card's switch SHALL show On or Off after it, and its remove button SHALL be a bin icon, named Remove layer, grey at rest and red on hover, removing at once and keeping the layer's settings for a re-add.

#### Scenario: A card's header
- **WHEN** a layer card is shown
- **THEN** its switch reads On or Off and its remove button is the bin

### Requirement: Skeleton provider waits for a rebuild

When the chosen Skeleton provider is missing or unavailable in a provider list read while a Rebuild or Update ran, Skeleton provider SHALL keep that choice, disabled and reading Refreshing, until the providers are read again after the rebuild. It SHALL label the choice unavailable or missing only once no rebuild runs, and SHALL NOT save another provider meanwhile.

#### Scenario: Chosen tracker rebuilt
- **WHEN** plugins rebuild and the chosen tracker's provider reads as missing or unavailable meanwhile
- **THEN** Skeleton provider is disabled and reads Refreshing, and once the rebuild has ended it shows the tracker again, or labels it unavailable when it still cannot run
