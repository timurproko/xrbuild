## Context

A development panel watches its `ui` folder and sends `assets-changed` with the changed paths, gathered over a 100 ms window. The page's reload client (`ui/features/shell/panel-reload.js`) swapped each changed stylesheet in place at once and scheduled a page swap for any other file; the page swap waits while the page is busy, an open dialog among the reasons. An Update's pull replaces the panel's files while Update's progress dialog is open, and a pull that renames classes changes stylesheets and scripts together.

`serveStatic` (`src/http.ts`) sent files with `readable.pipe(res)`. When the response closes early, `pipe` unpipes but does not destroy the file stream, so the file stays open. Pages loaded out of sight for a page swap and then replaced, and pages closed while they load, end responses early.

`collectBuildInputs` (`src/build-inputs.ts`) hashed every file of an app with one `Promise.all` and turned any failed read into the content `unreadable`. `verifyBuildReceipt` turned any failed receipt read into "run Build successfully", and `appRebuildReasons` turned any verification failure into a Rebuild reason.

## Decisions

1. Stylesheets wait with the page. When the changed paths include anything but stylesheets, when a page swap already waits, or while an Update job is queued or running, the reload client schedules the page swap and swaps no stylesheet; the new page loads every changed file. A running Update also counts as busy for the page swap, since the Update replaces files step by step and restarts the panel when it ends. A stylesheet saved alone on an idle page still swaps in place.
2. Close the file. `serveStatic` uses `stream.pipeline`, which destroys the file stream when the response closes early. The pipeline's error has no one left to answer, so it is ignored.
3. Bound the reads. Build inputs read at most 32 files at once, in the files' order, and stop at the first failure.
4. Tell a passing failure from a lasting one. `EMFILE`, `ENFILE`, `EBUSY` and `EAGAIN` say nothing about the file, so they fail the check; `verifyBuildReceipt` and `appRebuildReasons` pass them on. The status bar's list leaves such an app out and reads again later; Rebuild reports the error for that app and goes on with the others. A missing or forbidden file still counts as it did, so fingerprints of existing receipts do not change.

Alternatives rejected: retrying a failed read hides the shortage and still gives up some time; counting the failure as a change is what asked for Rebuild after each Rebuild; holding stylesheets back on every save would slow ordinary styling work, which the in-place swap exists for.

## Verification

A Chrome test opens a dialog, saves a script and then a stylesheet, then another stylesheet alone, and checks that no stylesheet is swapped while the dialog is open and that the swapped page has the newest of both. A second Chrome test starts an Update job, saves a stylesheet alone and checks it waits for the Update's end. A server test serves a large file to a client that leaves after the first bytes and checks the file is closed before it is read through. A build freshness test holds the process's file handles so that the receipt, then the app's files, cannot be opened, and checks that an unchanged app is never reported as needing Rebuild and that the check fails instead.
