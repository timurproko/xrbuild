## Why

During an Update of a development panel, the Update's progress dialog and the page behind it lost their layout until the dialog closed. After the Update, the panel asked for Rebuild again after each Rebuild, and a toast reported that it had run out of file handles (`EMFILE: too many open files`). Three causes lay behind this:

- The reload client swapped a changed stylesheet at once but held changed scripts back while a dialog was open. A pull that renames classes in both left the old markup styled by the new class names.
- A served file was sent with `pipe`, which leaves the file open when the page goes away before the file is sent, as a page loaded out of sight and then replaced does. Each such file kept one of the panel's file handles.
- Build input fingerprints opened all of an app's files at once and counted a file that could not be opened as unreadable content. Short of file handles, unchanged files got another fingerprint on each check, so the app counted as out of date after every Rebuild.

## What changes

- A stylesheet that changes with page files, while a page swap waits or while an Update runs comes in with the page swap, not on its own.
- Served files are sent with `pipeline`, which closes the file when the page goes away.
- Build input fingerprints read at most 32 files at once. A read that fails only for the moment (out of file handles, or the file held by another program) fails the check instead of changing the fingerprint; a missing or forbidden file still counts as before.

## Capabilities

### Modified Capabilities

- `control-panel`: development stylesheet reload, closing served files, and app build freshness when files cannot be opened for now.

## Impact

A development panel keeps the styles its page was drawn with through an Update and takes the new ones with the page swap. Pages that are replaced or closed while they load no longer use up the panel's file handles. An app whose files cannot be opened for the moment is not reported out of date for that reason; the check runs again later. Ordinary launches, a stylesheet saved on its own while the page is idle, and fingerprints of readable files are unchanged.
