# Control-panel spec delta

## ADDED Requirements

### Requirement: Core apps take the identity their site serves them under

Once per workspace, the panel SHALL give the embedded Launcher (the destination's root route) and UI Kit (route `ui-kit`) the publication identity that a configured destination's inventory already records for that route, replacing an ID the Publish tab minted earlier and keeping the selected publisher. The panel SHALL NOT adopt again after that, and SHALL change nothing when the destination is unreachable or does not serve the route.

#### Scenario: Both core apps are live

- **WHEN** the production site serves Launcher at its root and UI Kit at `ui-kit`, and the panel starts
- **THEN** each app's Publish tab shows the production publisher with its live version

### Requirement: A publisher chosen during the first save keeps the app's ID

A publication edit made while the app's first publication save is running SHALL be written with the pending publication's ID and SHALL NOT be refused as an invalid publication ID.

#### Scenario: Publisher picked at once

- **WHEN** a person opens Publish on an app with no publication and picks another publisher before the first save ends
- **THEN** the second save carries the same ID and the choice is kept

### Requirement: Not-live reason names a package association difference

When a published app is not live because the site's `assetlinks.json` differs from the workspace's package associations, its reason SHALL say so instead of reporting a version difference.

#### Scenario: Associations missing

- **WHEN** the site serves a package association the workspace does not hold
- **THEN** the status reason names `assetlinks.json` and does not say a different version is served
