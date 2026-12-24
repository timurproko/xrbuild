## RENAMED Requirements

- FROM: `### Requirement: Named selected-recording deletion`
- TO: `### Requirement: Named per-take deletion`

## MODIFIED Requirements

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

### Requirement: Distinct position, trim and name interactions

The Recordings header transport SHALL use the standard slider thumb for position and vertical In and Out handles centered across the same track line, with labels centered above them. The two marks SHALL identify the playable span without horizontal arms or a separate range bar. Position and trim SHALL remain independently operable at coincident positions. Hovering or focusing a take SHALL only reveal its Rename and Delete buttons, as on a Builds row, leaving the row's look unchanged.

#### Scenario: Seek or trim at the same position
- **WHEN** the playhead coincides with In or Out and the person operates one control using the pointer or keyboard
- **THEN** seeking changes position without editing the saved range, and trimming changes the selected boundary without activating another control

#### Scenario: Take hover and explicit rename
- **WHEN** the person hovers over a take, then uses its Rename button
- **THEN** hover shows the Rename and Delete buttons without changing the row's background or text, an edit-field treatment or a name tooltip, and only Rename opens the shared name editor
