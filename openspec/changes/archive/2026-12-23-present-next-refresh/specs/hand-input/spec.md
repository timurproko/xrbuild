## ADDED Requirements

### Requirement: The host can present each page picture at the next refresh

With `--present-next-refresh=on` (off by default), Sync render with tracking off and a hand input shown on a display, the host SHALL make its swap chain waitable and SHALL NOT wait inside Present. Its loop SHALL sleep on the swap chain's frame-latency handle and on the browser's request for work, and present as soon as a new page paint is copied and a slot is free. With no new paint it SHALL present the last picture once the slot has been free for one refresh.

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
- **WHEN** the option is off, or Sync render with tracking is on at launch
- **THEN** the host paces and presents exactly as it did before the option
