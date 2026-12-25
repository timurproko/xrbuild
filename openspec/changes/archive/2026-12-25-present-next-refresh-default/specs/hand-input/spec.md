## MODIFIED Requirements

### Requirement: The host can present each page picture at the next refresh

Unless the host starts with `--present-next-refresh=off`, a run with a hand input shown on a display and Sync render with tracking off at launch SHALL get a waitable swap chain and SHALL NOT wait inside Present. Its loop SHALL sleep on the swap chain's frame-latency handle and on the browser's request for work, and present as soon as a new page paint is copied and a slot is free. With no new paint it SHALL present the last picture once the slot has been free for one refresh.

#### Scenario: A hand run with no present option
- **WHEN** the host starts with a hand input shown on a display, Sync render with tracking off and no `--present-next-refresh` option
- **THEN** it presents at the next refresh and its start line says `present at the next display refresh`

#### Scenario: A paint lands while a slot is free
- **WHEN** a page paint is copied while the swap chain has a free slot
- **THEN** the host presents it at once and the Present call returns without waiting for the display

#### Scenario: A paint lands while the swap chain is full
- **WHEN** a page paint is copied and no slot is free
- **THEN** the host presents the newest copied picture when the next slot opens, and earlier unshown paints are skipped

#### Scenario: No new paint
- **WHEN** a slot has been free for one refresh and no new paint has been copied
- **THEN** the host presents the last picture again

#### Scenario: Option off or Sync on
- **WHEN** the host starts with `--present-next-refresh=off`, or Sync render with tracking is on at launch
- **THEN** the host paces and presents exactly as it did before the next-refresh present, and its start line names the option off or Sync on

#### Scenario: No hand input shown on a display
- **WHEN** the run has no hand input, or is the hidden diagnostic renderer or an icon render
- **THEN** the host keeps the browser's timer and the blocking Present, and its start line says the next-refresh present needs a hand input shown on a display
