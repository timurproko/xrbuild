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

## Runtime preparation before Build

Prerequisite resolution stays data only. Before staging, the Build job (and source export) lists the selected runtime
nodes of each delivery owner with the same conditions resolution uses, and checks each generation as resolution would.
For one that is missing or does not check, it loads the owning plugin's `delivery-runtime-setup` export and calls
`prepare` with the node, the app's plugin settings, the owner, its source and dependency roots, the user root, core and
workspace, the job log and its cancel signal. The plugin writes the generation and receipt from files on this machine;
the panel checks it again and fails the build if it still does not check. One preparation per generation runs at a
time; a second Build waits for it. A plugin without the export changes nothing: resolution reports it blocked as before.
The tracker plugin compiles its package-only provider and runs its existing checked preparation, replacing an outdated
generation only once the new one is in place.

## Generic build folder names in the author backstop

The raw-byte backstop searches staged binaries for each protected root, its last two components and its nearest
distinctive component. The host output folder ends in `Release` and app output in `dist`, so those single words
became fingerprints and matched supplier libraries (onnxruntime, cuDNN, OpenCV, librealsense) that name their own build
folders; their reviewed paths were then refused as protected. Build-configuration and output names join the generic
list, so the next folder up (for example the hashed host cache or the app's folder) is the distinctive fingerprint.
Full roots and trailing pairs are unchanged.

## Opening a folder without plugin discovery

Every API write first forces a plugin discovery scan (hashing enabled plugins' sources), about a second here. Opening a
folder or file in the shell uses no plugin service, so those routes skip it; other writes still scan first.
