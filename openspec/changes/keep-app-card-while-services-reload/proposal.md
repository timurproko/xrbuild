# Proposal

## Why

While the panel reloaded its plugin services, the Apps page redrew the app's Run, Publish and Build card from the empty interim answer: the Publish tab, the platforms other than Desktop, Embedded, the package title and version, Build and the Builds list disappeared and came back with defaults first. When a rebuild was needed, Publish and Build were replaced by "Locked until rebuild.", hiding builds that could still be used. The Headset notices on the same card also did not follow the panel's existing styles.

## What Changes

- The panel marks answers given while plugin services are absent, and the page keeps the last complete packaging and publication facts for each app until real ones return.
- While services reload, only Build and Publish wait, saying Refreshing; the rest of the card keeps its last known values.
- A pending rebuild no longer replaces Publish and Build: both stay drawn and earlier builds stay usable, and only Build, Publish, Activate, the Live version and Unpublish are disabled with a tooltip until the rebuild.
- Headset Build's "Publish this app before building for Headset." is a yellow warning row in the Builds row style, with no Go to Publish button.
- Headset Run shows the Quest as a grey Disconnected or green Connected status badge and offers the connection as one WiFi checkbox on the right.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the app card keeps its last known values while plugin services reload or wait for a rebuild.
- `platform-targets`: Headset Build's publication notice and Headset Run's status and connection controls.

## Impact

Panel server answers for projects and plugins (one added flag each), the Apps page loading, package and publication models, the workflow card, shared styles and the Design gallery's workflow card examples. Browser tests for the card during a reload and a pending rebuild. The Rebuild toast and status bar are unchanged.
