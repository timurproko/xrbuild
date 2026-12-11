## MODIFIED Requirements

### Requirement: Embedded recorder ownership

The recorder SHALL be a core-owned embedded plugin owning library UI, codecs, bounded storage/recovery and capture lifecycle. It SHALL reach core only through published plugin contracts. Core SHALL supply neutral target/source/activity hosting, not recorder codecs or library services. This slice SHALL NOT implement playback or start acquisition.

#### Scenario: Plugin not selected or disabled
- **WHEN** the recorder plugin is unavailable or disabled
- **THEN** its contributions are absent, acquisition continues unchanged and existing recordings remain untouched

#### Scenario: Foundation installed without source integration
- **WHEN** the multi-track storage foundation is present but no compatible capture capability is available
- **THEN** Record remains unavailable and storage helpers alone cannot start acquisition or inject input

### Requirement: Honest staged recording controls

Record SHALL sit immediately after Pause, red only for a running target whose enabled kinds are all recordable and which has actual available input, otherwise grey. During capture it SHALL be pressed with plain red Recording; finalization SHALL show plain Saving. Tooltip SHALL remain Record. Eligibility SHALL NOT start a provider or rely on running flags alone.

#### Scenario: Existing live target without capture support
- **WHEN** a managed app or Hands session runs but no compatible recording backend is available
- **THEN** Record remains unavailable with bounded internal guidance and no recording or synthetic source starts

#### Scenario: Unsupported enabled app input
- **WHEN** an app has fresh hands but also enables unsupported mouse or keyboard capture
- **THEN** Record is unavailable rather than recording only the hand subset

### Requirement: Flat single-selection Recordings console

Recordings SHALL be a tab beside Jobs, Logs and Debug in the existing console with a status-bar opener. Its idle empty state SHALL be exactly No recordings yet. Each flat row SHALL contain only an inline-editable name and time range. Selection SHALL be singular, with no row disclosure, details, status chips or per-row action cluster.

#### Scenario: Modified or keyboard selection
- **WHEN** the person selects another recording with modifiers or the keyboard
- **THEN** only that item is selected and becomes the single transport target

#### Scenario: Empty library
- **WHEN** no saved recordings exist and no capture/finalization is active
- **THEN** the drawer body shows only the standard centered plain No recordings yet. note, with no transport strip

### Requirement: One fixed range transport

A nonempty library or active capture SHALL have one transport fixed below its toolbar. Play/Stop SHALL remain unavailable with visible labels and no tooltips. Idle position/In/Out/time SHALL retain non-destructive ordered range edits. Capture SHALL instead show a red head and current/max with no In/Out or seeking. Only the list SHALL scroll.

#### Scenario: Range changes
- **WHEN** the person adjusts In or Out to a valid ordered idle range
- **THEN** it persists without rewriting raw samples

#### Scenario: Long list scrolls
- **WHEN** list content exceeds the resized drawer height
- **THEN** toolbar and transport remain visible while only the body scrolls

#### Scenario: Capture into an empty library
- **WHEN** a real take is recording or saving with no saved entries
- **THEN** the same live transport is visible without adding a player or changing the viewport

## ADDED Requirements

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

Successful finalization SHALL select the newly committed clip once and restore ordinary range controls without auto-Play. User-facing title/notifications SHALL say Input recorder; technical hand-recorder folder/id/config and existing settings/library SHALL remain unchanged.

#### Scenario: Save succeeds
- **WHEN** the take's raw file and sidecar are committed
- **THEN** its row appears selected, with full initial range and no new row details or controls

#### Scenario: Existing duration setting
- **WHEN** this delivery is installed over an existing enabled recorder
- **THEN** its enablement, configured duration and recorded files retain their identity without migration
