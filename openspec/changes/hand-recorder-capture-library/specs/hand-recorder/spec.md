# Spec Delta

## Purpose

Retains raw hand provider publications in a private local library through a core-owned embedded plugin, with compact recording controls in the existing panel header and console.

## ADDED Requirements

### Requirement: Embedded recorder ownership

The recorder SHALL be a core-owned embedded plugin owning its UI, capture session/deadline, format, storage and library operations. It SHALL reach core only through published plugin API contracts. Core SHALL provide neutral hosting and publication plumbing, not recorder-specific UI, file codecs or library services. No hardware provider ABI change SHALL be required.

#### Scenario: Plugin not selected or disabled
- **WHEN** the recorder plugin is unavailable or disabled
- **THEN** its contributions are absent, acquisition continues unchanged and existing recordings remain untouched

### Requirement: Owned raw publication observation

The public observation capability SHALL expose owned immutable validated publications from an existing managed Hand app or Hands session before latest-wins drops and before global correction, geometry, filtering or scene mapping. Observations SHALL retain source/session/epoch, publication sequence and original native fields/clocks. It SHALL NOT acquire or transfer the provider lease.

#### Scenario: Provider outpaces rendering
- **WHEN** valid provider publications arrive faster than the target renders, including while rendering is paused
- **THEN** the observer receives those publications in order until an explicit bound ends observation, independently of live latest-wins delivery

#### Scenario: Borrowed callback storage changes
- **WHEN** the provider reuses a borrowed frame buffer after its callback returns
- **THEN** previously accepted observation data remains unchanged

#### Scenario: Invalid or sanitized publication
- **WHEN** publication validation rejects or sanitizes provider data
- **THEN** the event is diagnosed as a gap or rejection and is not represented as an intact raw publication

#### Scenario: Overflow or retired epoch
- **WHEN** the observation bridge fills or its source epoch retires
- **THEN** capture is fenced with the explicit reason, late observations are refused and ordinary acquisition is not blocked

### Requirement: Fresh live source eligibility

Record SHALL be available only while the current eligible target actually produces fresh valid realtime hand publications. A fresh zero-hand publication SHALL count as data. Run flags, stale history, Debug background, Hand-disabled and unmanaged targets SHALL NOT imply eligibility. Playback and recording SHALL be mutually exclusive and Record SHALL never start a provider.

#### Scenario: Fresh empty detection
- **WHEN** a running Hand source produces valid fresh empty hand sets
- **THEN** Record is available without pretending a hand was detected

#### Scenario: Source has stalled or never published
- **WHEN** a target is marked running but has no valid publication within the shared freshness allowance
- **THEN** a new recording cannot begin and the Record icon is disabled grey

### Requirement: Compact Record header control

The plugin SHALL place a round Record icon immediately after Pause. It SHALL be red when available and grey when disabled. During capture the same round red icon SHALL be pressed and status SHALL read plain red Recording. Finalization SHALL read plain Saving. Status labels SHALL be capitalized, without top-bar timers or dots, and remain bound to the real target lifecycle.

#### Scenario: Record and finish
- **WHEN** the person starts an eligible recording and later activates its pressed Record control
- **THEN** the icon keeps its shape, capture shows Recording, finalization shows Saving and no top-bar timer appears

### Requirement: Standard duration configuration

The recorder SHALL expose Max clip duration (seconds) through normal plugin Settings, default 120 with integer bounds 5–600 and step 1. Capture SHALL pin the validated effective limit at start. Settings SHALL use existing revision-safe persistence and busy rules, never a custom recorder settings page or a hand preset field.

#### Scenario: Later limit change
- **WHEN** an accepted config change occurs after a take has begun
- **THEN** the active take retains its pinned limit and the new value applies only to a later take

#### Scenario: Invalid configuration
- **WHEN** the effective duration is nonfinite, fractional, wrongly typed or outside its bounds
- **THEN** Record is refused with guidance rather than silently clamping or starting an unbounded take

### Requirement: Backend bounded capture lifetime

Capture SHALL be owned by one backend session per resolved home and use a monotonic deadline independent of publications, rendering and browser visibility. Manual finish, maximum duration, target stop and source retirement SHALL fence late observations and finalize accepted data exactly once. Target stop or the duration limit SHALL NOT ask for confirmation.

#### Scenario: Hidden page or stalled provider reaches maximum
- **WHEN** a recording's pinned deadline arrives while its page is hidden, rendering is paused or publications stall
- **THEN** the backend ends capture and finalizes without waiting for another frame or a browser timer

#### Scenario: Target stops while recording
- **WHEN** the owning app or Hands target stops during capture
- **THEN** the take automatically finishes and saves its accepted prefix with the real stop reason

#### Scenario: Concurrent Record requests
- **WHEN** two clients request capture against the same home at once
- **THEN** at most one writer owns the session and the other receives its current state or an explicit conflict

#### Scenario: Stop races deadline or retirement
- **WHEN** manual finish, deadline and target retirement race
- **THEN** only one finalization occurs and no late packet enters the completed take

### Requirement: Readable raw file and resolved-home storage

New recordings SHALL use readable versioned JSON under the server-resolved integration home's recordings directory. They SHALL preserve panel-metre provider data, all native signals/confidences, capabilities, original clocks and source/session provenance without global adjustments or playback-setting authority. Project-root selection SHALL NOT relocate the library.

#### Scenario: Isolated dev home or separate projects
- **WHEN** the panel uses an isolated integration home and a separately selected project repository
- **THEN** recordings belong only to that integration home's recordings directory, without copying back or using the projects or model-runtime directory

#### Scenario: Raw precision and missing hands
- **WHEN** a take includes optional native signals, unchanged consecutive poses and empty hand sets
- **THEN** readable JSON retains round-trip numeric values, original evidence and observations without invented gestures or render-sampled omissions

#### Scenario: Passive library discovery
- **WHEN** the person opens Recordings or Settings before recording
- **THEN** no recording directory, config file, device or take is created merely by discovery

### Requirement: Durable bounded local library

Capture SHALL stream with bounded queues into recoverable partial storage and publish a validated durable final clip atomically. Immutable raw data SHALL have stable IDs and revisioned name/range metadata. Failed writes, overflow and safety bounds SHALL report the actual reason, never false success. Library operations SHALL require authenticated same-origin contained regular-file access with bounded inputs and revision protection.

#### Scenario: Writer fails or process is interrupted
- **WHEN** storage fails or capture ends unexpectedly before final publication
- **THEN** recoverable data is retained, no invalid clip is claimed Saved and discovery does not silently delete or promote it

#### Scenario: Malformed path or stale metadata write
- **WHEN** an operation supplies an arbitrary path, linked file, invalid ID or stale revision
- **THEN** it is refused without modifying recordings or unrelated data

#### Scenario: Ordinary longer configured clip
- **WHEN** a valid configured clip exceeds the retained recorder's old encoded-byte or sample limits
- **THEN** it is governed by the new documented bounded writer, not silently truncated to the old format's limits

### Requirement: Flat single-selection Recordings console

Recordings SHALL be a tab beside Jobs, Logs and Debug in the existing console and open from the status bar. Its empty state SHALL be exactly No recordings yet. Each flat row SHALL contain only an inline-editable name and time range. Selection SHALL be singular. There SHALL be no row disclosure, details, status chips or per-row action buttons.

#### Scenario: Modified selection click
- **WHEN** the person selects another recording with or without modifier keys
- **THEN** only that item is selected and becomes the global transport target

#### Scenario: Empty library
- **WHEN** no saved recordings exist
- **THEN** the drawer shows the standard centered plain No recordings yet. note

### Requirement: Existing inline rename behavior

Recording names SHALL use the actual shared Apps name editor: selected text, internal apply/cancel controls, Enter/apply commit, Escape cancel and focus-leaving commit. Names SHALL be trimmed and limited to 100 characters; blank input SHALL keep the existing name. Rename SHALL preserve raw file identity and unrelated metadata.

#### Scenario: Cancel or blank rename
- **WHEN** the person cancels with Escape or submits a blank name
- **THEN** the existing display name and raw clip remain unchanged

#### Scenario: Rename loses focus
- **WHEN** a nonempty changed name leaves the shared editor by ordinary focus movement
- **THEN** the revision-safe name change commits once, while clicking its cancel control cancels instead

### Requirement: Named selected-recording deletion

The toolbar Delete action SHALL target only the selected recording after the standard confirmation with title Delete recording?, its name as the muted description and Cancel / Delete. Cancel SHALL preserve it. Confirmation SHALL recheck identity/revision and refuse an actively used file until its operation ends; other recordings SHALL remain unchanged.

#### Scenario: Confirm one deletion
- **WHEN** the person confirms Delete for a selected recording
- **THEN** only that recording and its metadata are removed and its selection clears

#### Scenario: Selection changed behind the confirmation
- **WHEN** the selection changes or metadata becomes stale while confirmation is open
- **THEN** the operation cannot delete a newly selected recording or silently overwrite the newer state

### Requirement: One fixed capture and range transport

The drawer SHALL have one transport fixed below its toolbar with Play, Stop, one position track, In/Out handles and time readout for the selection. During capture it SHALL show the live take's advancing red head and current/max time against the pinned maximum, without In/Out or available Play. Durable save SHALL select the new take and restore normal controls.

#### Scenario: Capture while a saved item is selected
- **WHEN** a new take starts with another clip selected
- **THEN** the single strip switches to live capture time rather than changing the selected clip's range

#### Scenario: Saved take becomes selected
- **WHEN** finalization successfully publishes a clip
- **THEN** the new item is selected and the normal range transport shows its duration

#### Scenario: Range changes
- **WHEN** the person adjusts a selected clip's In or Out point
- **THEN** a validated ordered range within its duration persists non-destructively without rewriting raw samples

### Requirement: Honest staged playback availability

The capture/library delivery SHALL NOT claim playback before a compatible recorded-input target advertises and acknowledges it. Play/Stop SHALL remain unavailable in this slice with capability guidance. No separate player, viewport changes, layer chooser, automatic hardware acquisition or recorded-profile application SHALL stand in for later current-target replay.

#### Scenario: First-slice library has a selected clip
- **WHEN** a clip is selected but no recorded-input adapter is implemented for the current target
- **THEN** range editing remains available but Play cannot claim to feed the target or show Playing

### Requirement: Local privacy and retained compatibility

Motion recordings SHALL remain local user data, never automatically uploaded, copied into packages/source exports or placed in product sources. Existing raw, pose and media readers/files SHALL remain intact without automatic conversion or migration. The retained v1 recorder's frozen-profile replay SHALL not become the new current-target playback implementation.

#### Scenario: Existing legacy library or packaged app
- **WHEN** the new plugin is installed or an app is built/exported
- **THEN** existing files stay unchanged and private motion data is not included in the output
