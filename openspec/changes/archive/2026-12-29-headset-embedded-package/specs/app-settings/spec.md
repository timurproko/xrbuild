## MODIFIED Requirements

### Requirement: Delivery freezes saved App values in its page

Build with embedded content and Publish SHALL stamp the saved effective values into their delivered page, not into source or shared build output. A package that opens a published page, including Headset, SHALL use that release's stamp. Build SHALL NOT display a re-publishing hint for App settings.

#### Scenario: Embedded package on another machine

- **WHEN** an embedded package is built from saved settings and later run with no panel
- **THEN** the app reads the values frozen at build time without polling

#### Scenario: Change settings after publishing

- **WHEN** the person changes a saved setting after publishing and opens the same published page or rebuilds a published-only launcher
- **THEN** the old release keeps its values until the app is re-published
- **AND** a launcher at the same address sees the new values on its next page load after re-publication
