## ADDED Requirements

### Requirement: Panel-initiated document reload retains the visible workspace

When restart or idle development reload requires a fresh document, the panel SHALL preserve the outgoing view with Reloading status until the replacement view is ready where the browser supports retaining the frame. The outgoing view SHALL NOT accept input during the swap. If the browser skips the transition or the handoff exceeds its bounded wait, the page SHALL show loading feedback without a modal.

#### Scenario: Changed browser files require a new document
- **WHEN** the panel replaces an initialized document and the new document still needs its startup data
- **THEN** the outgoing view and Reloading status remain visible on a supported browser until the new view is revealed
- **AND** the replacement restores the saved view and takes over on the same route without adding history

#### Scenario: The browser cannot hold the old frame
- **WHEN** the browser skips the frame transition or the new view is not ready within the bounded handoff wait
- **THEN** the replacement shows visible loading feedback instead of a blank workspace while its data settles
