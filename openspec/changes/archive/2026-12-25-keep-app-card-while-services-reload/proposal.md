# Proposal

## Why

While the panel reloaded its plugin services, the Apps page redrew the app's Run, Publish and Build card from the empty interim answer: the Publish tab, the platforms other than Desktop, Embedded, the package title and version, Build and the Builds list disappeared and came back with defaults first. When a rebuild was needed, Publish and Build were replaced by "Locked until rebuild.", hiding builds that could still be used. The Headset notices on the same card also did not follow the panel's existing styles.

## What Changes

- The panel marks answers given while plugin services are absent, and the page keeps the last complete packaging and publication facts for each app until real ones return.
- While services reload, only Build and Publish wait, saying Refreshing; the rest of the card keeps its last known values.
- A pending rebuild no longer replaces Publish and Build: both stay drawn and earlier builds stay usable, and only Build, Publish, Activate, the Live version and Unpublish are disabled with a tooltip until the rebuild.
- Headset Build's "Publish this app before building for Headset." is a yellow warning row in the Builds row style, with no Go to Publish button.
- Headset Run shows the Quest as a grey Disconnected or green Connected status badge and offers the connection as one WiFi checkbox on the right.
- The Design section's sidebar has two tabs, Components and Samples, with search behind an icon in their row; Tokens is a section of Components, and items sit at their header's left edge.
- A Design page has no group row and shows its variants, tokens and usage as tabs of one card, leaving out a tab it has nothing for.
- The app's AI tab shows no note while a provider is ready. While none is ready it is one Not configured row with a small Configure button that opens the Plugins page with the Agents plugin selected; the app's saved AI settings stay.
- The panel marks an AI answer given while plugin services are absent, and the AI tab keeps the providers it knew until the Agents plugin answers again.
- The status bar's More menu has a separator line between the last tab checkbox and Rebuild all.
- A page shows no scrollbar while its Loading card shows.
- On the Debug page's Widgets tab, a group heading keeps the space above and below that the left sidebar's section headings have.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the app card keeps its last known values while plugin services reload or wait for a rebuild.
- `platform-targets`: Headset Build's publication notice and Headset Run's status and connection controls.
- `control-panel`: the Design section's sidebar tabs and page card, the AI tab's note and Not configured row, the More menu's second separator and the page scrollbar while Loading shows.
- `debug-module`: the space around the Widgets tab's group headings.

## Impact

Panel server answers for projects and plugins (one added flag each), the Apps page loading, package and publication models, the workflow card, shared styles and the Design gallery's workflow card examples. Browser tests for the card during a reload and a pending rebuild. The Rebuild toast and status bar are unchanged. The Design section's shell, page view and token pages with their styles and tests; the AI tab, its project route (one added flag) and a Settings action that opens the Agents plugin, with browser and server tests.
