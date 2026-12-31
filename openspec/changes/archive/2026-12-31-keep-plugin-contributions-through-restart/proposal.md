## Why

While XR Build restarted after an Update, the Apps page lost what plugins put on it: the Publish tab, every platform
but Desktop, Embedded, the package title and version, Build, the Camera button in the run control and the Recordings
tab in the status bar. They came back only once the new panel had loaded its plugins, so the cards jumped. The earlier
fix that keeps the app card whole held only while the page kept its document: the last plugin list was not saved while
a Rebuild was pending, as it often is after an Update, and console tabs and run controls were not remembered at all, so
a page that the restart reloaded had nothing to draw them from.

## What Changes

- The Apps page keeps every plugin answer that carries its services as the last known one, also while a Rebuild is
  pending. A page reloaded by a restart draws its platforms, package fields, Build and Publish from it.
- The panel remembers each extension's console tabs and run controls as they were drawn. A page that a restart reloads
  draws them in place, disabled, until the extension mounts again.
- A plugin that the Update removed or turned off goes once the new panel has loaded: an answer that no longer names an
  extension takes its remembered tab and controls away.

## Impact

Affects the Apps page's plugin list, the panel extension host and the console's tabs on every page with the status bar
(Apps, Settings, Plugins, Debug and the tool pages).
