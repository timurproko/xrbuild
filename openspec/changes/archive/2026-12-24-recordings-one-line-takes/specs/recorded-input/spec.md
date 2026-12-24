## MODIFIED Requirements

### Requirement: Single acknowledged drawer transport

The recorder's header transport SHALL control one selected clip through acknowledged backend state and revision-safe seconds-to-milliseconds conversion. Selection SHALL release the former lease before changing without auto-Play. Stop SHALL retain position without stopping the target. The technical plugin identity SHALL remain, with no track chooser, extra player or speed/loop; Play and Stop are icon buttons named by their tooltips.

#### Scenario: Drag races a newer selection
- **WHEN** range/position edits overlap a selection or response-generation change
- **THEN** stale edits cannot retarget another clip and only the latest admitted acknowledged state updates the transport

#### Scenario: Paused target or position at Out
- **WHEN** Play adopts an already-paused target or restarts from Out
- **THEN** Pause is retained, and an explicit restart uses In without pretending a file open or profile response means Playing

#### Scenario: Capture or active file conflict
- **WHEN** capture owns the shared activity reservation or an edit/delete conflicts with an active clip
- **THEN** playback/file mutation refuses safely using the common ownership and library revision guards, never an independent in-memory-only flag
