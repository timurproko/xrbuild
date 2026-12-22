## Context

The Apps page script raises the Rebuild needed toast (`components-rebuild`) from `renderDetail` in `ui/apps/workflow.js` whenever the selected app's Publish or Build is locked until a rebuild. The status bar's Rebuild (`ui/status-bar.js`) follows what the page pushes with `renderHost`, which runs after a project or plugin list read, and the bar's own status reads. `loadHost` keeps the host read at once but pushes it to the bar only after the plugin list read that follows, which is slow on a real panel. About seventy places redraw the Apps detail, so the toast could come first.

## Goals / Non-Goals

**Goals:** The Rebuild needed toast never appears while the status bar does not show Rebuild, and appears as soon as it does.

**Non-goals:** Change when the bar shows Rebuild, the maintenance priority, the toast's text, action or closing; close the toast when the bar hides Rebuild.

## Decisions

- The toast's raise checks the bar: it happens only while the bar shows Rebuild. The check lives in one place (`syncRebuildToast`), used by `renderDetail`.
- The bar announces a change in what it shows with an `xrb-status-shown` event on the document, after it has drawn it (the bar draws synchronously). The Apps page script listens and runs the same toast check for the selected app, so a waiting toast follows the label at once without a full redraw.
- `shows(id)` on the status bar answers whether it shows an item now, so the page reads the bar's own decision (priority, a settling rebuild, a closed session) instead of repeating it.

## Risks / Trade-offs

- While Restart has priority over Rebuild in the bar, the toast waits until Restart is done and Rebuild shows. Build and Publish still show they are locked until a rebuild.
- In the Plugins page case the toast now appears when the bar's Rebuild does, at the end of the slow plugin list read, a little later than before.

## Validation

A Chrome test saves a plugin setting on the Plugins page while the host answers that a rebuild is needed, holds the project and plugin list reads, and makes the Apps detail redraw with a panel event; it records every moment the toast is up while the bar has no Rebuild. Before, the toast appeared in that window; after, it waits and appears with Rebuild once the reads end. Pictures of the Plugins page at that moment and after the reads end, before and after.
