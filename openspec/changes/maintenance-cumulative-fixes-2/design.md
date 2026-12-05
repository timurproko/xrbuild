# Design

## Preparing stages

The launcher keeps printing its detailed lines to the terminal. The page maps only lines that start a stage to a fixed
sentence (Copying your workspace, Copying plugins, Opening your workspace, Starting the panel); any other line,
warnings included, leaves the shown sentence unchanged. The file count and the failure display are unchanged.

## Floating lists in modal dialogs

A modal dialog is in the browser's top layer, above anything attached to the body. `floatingHost` now returns the
nearest `dialog:modal` holding the control, before the fullscreen element and the body, so every dropdown and popover
in a modal dialog is attached inside it.

## Build on the first press

The package title saves on change, which fires on blur when Build is pressed. The save redrew the panel synchronously,
replacing the Build button between press and release, so the browser dispatched no click. While a pointer is pressed
the redraw now waits for its release and runs after the click it ends. Build also waits for pending settings writes
before requesting the package, so the package uses the title just typed.

Build was also disabled, still reading "Build", while the packager status was checked again (after every load, platform
switch or plugin change, about two seconds), so a press there did nothing. A packager last known ready now keeps Build
pressable during that check. The press disables Build and opens the dialog at once; the build then waits for a platform
save, pending settings writes and the check, and closes the dialog to show Setup if the check finds tools missing.
Build stays disabled while this app's own build is queued or running.

## Plugin dependencies in discovery

Discovery skipped `node_modules`, so installing a plugin's dependencies did not change its snapshot. Each plugin
package now records where each direct dependency resolves (missing, link target or directory stamp) as a code entry.
A change after the panel loaded the plugin takes the existing restart-required path, because a failed or older import
stays cached in the running process.

## Prepared runtimes in the development snapshot

Instead of verifying declared hand-processing runtimes at copy time, the snapshot mirrors every generation under
`<user root>/plugins/<runtime>/<generation>`, skipping caches, downloads, build folders, locks and generations still
being prepared. Only the receipt's `source` is rebound from the source workspace to the snapshot workspace; owner,
fingerprints and file hashes stay as prepared, so consumers verify the copy exactly as the original and a stale
generation fails in both launches alike. The mirror runs at preparation and on every reuse: a generation whose rebound
receipt differs (or is absent) is copied to a temporary sibling and swapped in; an unchanged one is kept. The regular
user root is never written.
