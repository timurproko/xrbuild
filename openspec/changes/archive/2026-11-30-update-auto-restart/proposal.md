# Proposal

## Why

After an Update that changes loaded code, the panel shows "Updated, restart needed" and waits for a Restart click. The person already asked for the update; the extra modal step only delays loading the new code.

## What Changes

- When an Update finishes successfully and reports that a restart is needed, the panel restarts itself in place and reloads the page, without showing the Restart/Close step.
- The automatic restart never forces active work: if an app is running or other panel work is active, the restart is refused and the dialog keeps offering Restart and Close as today.
- An Update that fails or partially fails keeps the result dialog open with its Restart control, so the failure stays readable.
- A running app shows its status and a Stop button in the header of every page (Hands, Debug, Cameras, Plugins, Settings and tool pages), so it can be stopped without returning to Apps. Debug and Hands sessions keep stopping when their page is left.
- A workspace plugin built by one checkout of the core stays valid in another checkout that compiles plugins against the same plugin SDK and pinned dependencies, so a development worktree and the main checkout no longer invalidate each other's plugin builds.
- A hand-mesh plugin, which builds its own program through setup, is never marked invalid by a leftover native build receipt.
- The Hands Mesh tab fits the sidebar like the other tabs: its dropdowns, help and sliders take the sidebar's width, and in a narrow sidebar a layer's Install and state badge move below its title.
- Start/Stop and its status form one compact run control centred in every header; the status is coloured like the running app's dot in the Apps list (starting yellow, running green, stopping red), and neither moves as the state changes.
- Restarting the panel never shows an error dialog for requests refused or unanswered while the new process starts, and it keeps the loaded plugin list meanwhile.
- The Hands Display tab gains Skeleton shininess, which makes the skeleton glossier or more matte in the preview and in running apps.
- The Hands provider list offers Synthetic hands: two still hands in an open pose, with no device, for adjusting how hands look.
- Every run control gains Pause: a native app or Debug run holds its frame loop with the last frame on screen, and Hands freezes its preview while acquisition continues; the button stays pressed while paused and responds on the click.
- The Hands preset menu works like Debug's: it lists only presets the person added, with no permanent Default entry; the base settings apply when none is selected.
- Debug ships new built-in presets (Performance, Cameras with an IR view, System at full width) and outlined widget tiles in its library.
- Installing a plugin's Python packages reports download progress in bytes, so a multi-gigabyte wheel (CUDA torch) no longer looks stuck at 0%.
- The Rebuild dialog has Cancel, like prerequisite installs: it stops the build's whole process tree and the job ends as Rebuild cancelled.
- Workspace sidebar scrollbars sit in the sidebar's side padding instead of over the list items.
- The Hands Display widget shows a mesh layer whose prerequisites are not installed as disabled and unchecked, and the host never queries a hand-mesh plugin's folder for provider DLLs.

## Capabilities

### Modified Capabilities

- `hands-module`: Display adds Skeleton shininess.
- `debug-module`: new built-in presets and widget library tiles.

- `control-panel`: Update activation restarts automatically after a successful Update when the panel is idle; a running app's status and Stop appear in every page header; workspace plugin builds are shared between core checkouts with the same plugin ABI.

## Impact

`packages/control-panel/ui/features/console/rebuild-dialog.js` (Update follow-up), `ui/features/shell/navigation.js` (a non-forcing in-place restart and the shared header), a new `ui/features/apps/app-run-header.js`, `GET /api/run/state`, native build receipts in `src/plugin-artifacts.ts` and the plugin catalog, their tests.
