## MODIFIED Requirements

### Requirement: Honest staged recording controls

Record SHALL sit immediately after Pause, red only for a running target whose non-deferred enabled kinds are recordable and available, otherwise grey. Keyboard/text/IME SHALL be explicitly deferred, never recorded. During capture it SHALL be pressed with plain red Recording; finalization SHALL show plain Saving. Tooltip SHALL remain Record. Eligibility SHALL NOT start a provider or rely on running flags alone.

#### Scenario: Existing live target without capture support
- **WHEN** a managed app or Hands session runs but no compatible recording backend is available
- **THEN** Record remains unavailable with bounded internal guidance and no recording or synthetic source starts

#### Scenario: Unsupported enabled app input
- **WHEN** an app enables a non-deferred kind without a ready capture adapter
- **THEN** Record is unavailable rather than recording only the supported subset

#### Scenario: Deferred keyboard enabled alongside mouse
- **WHEN** a capture-ready Desktop app enables Mouse and Keyboard
- **THEN** Record captures Mouse only, explicitly drops every keyboard/text publication and creates no keyboard track

#### Scenario: Only deferred input enabled
- **WHEN** a target enables only keyboard/text input
- **THEN** Record remains unavailable because there is no recordable enabled kind

### Requirement: Flat single-selection Recordings console

Recordings SHALL be a tab beside Jobs, Logs and Debug in the existing console with a status-bar opener. Its idle empty state SHALL be exactly No recordings yet. Each flat row SHALL contain an inline-editable name and the existing time-range detail, including recorded kind names when available. Selection SHALL be singular, with no row disclosure, extra details, status chips or per-row action cluster.

#### Scenario: Modified or keyboard selection
- **WHEN** the person selects another recording with modifiers or the keyboard
- **THEN** only that item is selected and becomes the single transport target

#### Scenario: Empty library
- **WHEN** no saved recordings exist and no capture/finalization is active
- **THEN** the drawer body shows only the standard centered plain No recordings yet. note, with no transport strip

#### Scenario: Saved mouse track presence
- **WHEN** a mouse or mixed mouse-and-hands take is committed
- **THEN** the existing row detail identifies Mouse and any Hands track beside its time range, without a new component, track chooser or second transport

### Requirement: Delivered-input privacy documentation

Recorder documentation SHALL distinguish implemented mouse/hands capture from deferred keyboard/text/IME and warn that clips may contain what was typed. The observation seam SHALL retain all delivered typing without field classification or filtering, but capture SHALL explicitly discard deferred kinds before persistence. Existing clips/settings SHALL remain unchanged.

#### Scenario: Seam available without clip integration
- **WHEN** the Desktop delivered-input producer is installed but its matching capture adapter is absent
- **THEN** documentation reports that distinction and Record does not silently start recording that kind

#### Scenario: Diagnostics and shipping
- **WHEN** the producer reports a fault or an app is packaged/exported
- **THEN** no typed payload or transient observation buffer enters routine logs or shipped output, and fixtures contain synthetic text only

## ADDED Requirements

### Requirement: Shared per-kind capture lifecycle

Enabled mouse and hands SHALL use per-kind capture adapters behind one capture lifecycle, shared active timeline, bounded writer and home activity reservation. Each kind SHALL have separable typed storage, frozen source identities and explicit provenance. Hands-only behavior SHALL remain unchanged. Adding a supported kind SHALL NOT require another lifecycle or file format.

#### Scenario: Mixed capture
- **WHEN** a Desktop app has Mouse and Hands enabled with both sources eligible
- **THEN** one take contains separate mouse and hand tracks with deterministic global order on the same active clock, and neither source is acquired or restarted

#### Scenario: Hands module
- **WHEN** Record is used in the Hands module
- **THEN** only its hand publications are captured; orbit, zoom, panel and drawer input cannot become a mouse track

#### Scenario: Capture versus replay
- **WHEN** capture or playback already holds the home's activity reservation
- **THEN** the competing operation cannot start, including capture of trusted replay-origin mouse events

### Requirement: Verified delivered mouse tracks

A mouse track SHALL record only the current capture-ready managed Desktop source's delivered mouse input, with original source sequence, clock mapping, uncertainty and surface provenance. Applied control frontiers SHALL fence admission; uncertain and paused time SHALL never be backfilled or count toward Max. Faults SHALL retain only a bounded verified prefix through the existing writer, recovery and sole reader.

#### Scenario: Delivered mouse data and boundaries
- **WHEN** the source publishes move, button, wheel, focus, cancel or capture-loss evidence
- **THEN** the mouse track preserves its supported absolute-surface payload and boundaries without inventing releases or recording keyboard/text events

#### Scenario: Pause and Resume frontiers
- **WHEN** intent and the matching applied control record bracket input
- **THEN** events after the intent watermark through the exclusive applied frontier are excluded, paused input stays excluded, and Resume starts a new active clock segment without adding uncertain or paused time

#### Scenario: Long pause and quiet maximum
- **WHEN** the target pauses for sixty seconds, resumes and later reaches Max without input or visible UI
- **THEN** the single backend save occurs at the pinned active-time maximum, not sixty wall seconds earlier or later

#### Scenario: Source fault or retirement
- **WHEN** the source retires, changes identity or clock, loses events, overflows or cannot verify a control edge
- **THEN** capture fences that source, ends the take once with explicit incomplete integrity and only verified events, or publishes no clip if no positive verified prefix exists

#### Scenario: Recovery and replay preflight
- **WHEN** a synthetic mouse take is saved or explicitly recovered after a crash
- **THEN** the sole reader verifies its independent mouse track and integrity, and the existing mouse replay preflight accepts the supported recorded prefix without a second parser or forged neutral checkpoint
