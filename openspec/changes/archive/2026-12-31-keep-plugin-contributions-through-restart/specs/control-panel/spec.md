## MODIFIED Requirements

### Requirement: The app card keeps its last known values while plugin services reload

While the panel reloads its plugin services, or a problem leaves them empty, the Apps page SHALL keep its last complete platforms and each app's last complete packaging and publication facts, including after the page reloads and while a Rebuild is pending, and SHALL change them only when a complete answer differs. Only Build and Publish SHALL wait, disabled and saying Refreshing, until the services return.

#### Scenario: Plugin services reload
- **GIVEN** a Station app shows Build with Station, Desktop and Headset, Embedded, its package title and version, and two builds
- **WHEN** the panel reloads its plugin services and announces the change
- **THEN** the card keeps the Publish tab, the three platforms, Embedded, the title, version and both builds, and Build is disabled with the tooltip Refreshing until the services return

#### Scenario: Page reopened during a reload
- **GIVEN** the page has shown the app's card once
- **WHEN** the page is reopened while the plugin services are still absent
- **THEN** it shows the same tabs, platforms, title, version and builds as before

#### Scenario: Update restart while a Rebuild is pending
- **GIVEN** a Station app shows its Build tab while the workspace has a Rebuild pending
- **WHEN** an Update restarts the panel, keeping the page's document or reloading it, and the new panel is still loading its plugin services
- **THEN** the page shows the Run, Publish and Build tabs, Desktop and Station with Station chosen, Embedded, the package title and version and Build in the same places as before the Update
