# Design

## Update collision check

`checkoutFetchedCommit` needs every untracked or ignored path that overlaps an incoming source path, in either
direction: the same path, a local path inside a folder that incoming turns into a file, or a local file where incoming
needs a folder. Listing all untracked files and filtering in the panel answers that, but its cost follows the size of
ignored build output rather than the size of the update.

The check now passes the incoming paths to `git ls-files --others` as literal pathspecs (case-insensitive on Windows),
so Git skips unrelated folders. A pathspec matches the path itself and anything inside it. The remaining direction, a
local non-folder at a parent of an incoming path, is found by inspecting each distinct parent on disk and adding the
ones that are not folders to the pathspecs. `ls-files` has no pathspec-from-file option, so paths go on the command
line in batches well under the Windows limit. The existing overlap filter still decides what is reported, so refusals
are unchanged.

Separately, `runGit` no longer feeds raw output through `LineSplitter` unless the caller passed `onLine`: NUL-separated
output has no line ends, so the splitter grew one string without bound and re-scanned it per chunk. A failed raw
command still reports its output lines. A caller that streams raw output keeps receiving lines.

## Status bar priority

Each item keeps its own needed, reason and blocked state. Visibility becomes one rule replacing the Restart-only rule:
an item shows when it is needed and no higher-priority item is needed, with priority Update, Rebuild, Restart. A
running Update keeps Update visible (it opens the progress dialog), so the lower items stay hidden for its duration.

Update's follow-through is unchanged and already present: it rebuilds outdated plugins and host, and a successful
Update that changed loaded code restarts the panel by itself. No server route or job changes.

### After a failed Update

An Update that stays available but cannot finish (a real source collision in the workspace, or an unreachable remote)
must not hold back work that would succeed: a restart into core code that did arrive, or a purely local rebuild. When
the most recent Update job in the console's job list ended as failed, the next lower needed action shows beside
Update: Rebuild, or Restart when no rebuild is needed. A queued or running retry, a successful Update or a cancelled
one returns to the single action. The job list belongs to the running panel process, so a restarted panel starts
again with the single action; that is acceptable because the restart itself was the held-back step.

Both rules are pure functions (`visibleMaintenance`, `latestUpdateFailed`) so they are tested without a browser.

## Startup dialog hint

The footer hint is hidden unless startup failed, where it still says to fix the problem and choose Retry. The
continuation sentence is removed from markup and script, so it cannot flash before the first state arrives. Closing
the tab still does not cancel setup; that stays documented in `docs/shortcut-startup.md`. The existing port-switch
requirement already forbade the hint during a confirmed switch and is widened to every running state.

## Pending platform choice

A platform click previews at once and then saves the whole manifest, which can take seconds for an embedded app's first
save. Project list reloads are triggered by server events (project, publication status, changed files) and replace
every project with the server's copy; settings writes are overlaid on that copy, but a pending platform save was not,
so the selector returned to the old platform until the save landed.

`loadProjects` now applies the pending choice to the incoming project the same way the click's preview does
(`retainPlatformPreview`), using the newest queued choice when the user clicked again. The overlay exists only while
`state.savingPlatform` names the project, so a failed or refused save still returns to what the server holds.

## Status bar top line

The bar already declares a one-pixel top border in the card outline colour, but it never showed: the page's bottom
fade is a pseudo-element anchored at `bottom: 100%` of the bar's padding box, which is the border's inner edge, so
the fade's opaque end covered the border. The fade now ends one pixel higher. No colour or height changes.

## Hands preset note

On Publish and Build, an app's Hands preset showed a sentence under the field when Hand input does not run on the
selected platform ("Desktop: ...: ... The app runs here without hand input."). It repeated the internal reason at
length beside a status pill that already names the state and carries the reason on hover. The sentence and its helper
are removed; the pill, the field and availability logic are unchanged.

## Hands data with slow reads

The Hands page polls its state every second, and each new read retires the one before it. On a workspace where the
read takes longer than a second, every answer was discarded: the page finished loading, but the adjustment editor,
which also wires the tab clicks, never mounted, so the tabs did nothing. The poll now skips while a read is in flight,
and the first read counts as one. Event-driven reads still retire older ones.

A rounded hover fill behind text tabs was tried in this change and withdrawn on review: tabs keep their brighter label
on hover and nothing else. The stale sidebar tabs browser test is updated to the current four Hands tabs, to a tab
pair whose heights differ, and to measure the visible space under New project.

## Segmented hover

Segmented choices (the app Platform selector and others) inherited the generic button hover: an accent tint and accent
border, which made a hovered unselected choice look nearly selected. Unselected choices now hover like a dropdown:
`--surface-2` fill and the field hover line. The pressed choice keeps its accent look on hover.

## Rebuild link failure

Rebuild failed with `LNK2019: unresolved external symbol InetPtonW` for `mesh-prerequisite-tests`. The trusted help
link check in `prerequisite_contract.cpp` calls `InetPtonW` from `ws2_32`; every other target compiling that file
links it directly or through the CEF standard libraries, and this one listed only `bcrypt userenv ole32 advapi32`.
`ws2_32` is added to that target. No source or behaviour change, so there is no spec delta for it.

## Embed during a platform save

Opening Build or choosing a platform can start a platform save, and the Embed toggle was disabled until it finished, so
it appeared greyed out for seconds with no reason shown. The lock existed because both writes replace the whole
manifest and an Embed write based on the old manifest could undo the platform. The toggle now stays enabled: a choice
made during the save is remembered per platform, shown at once, and written through the settings writer onto the
manifest the platform save produced. Only the newest choice is written, and nothing is written if it equals the saved
value.

## Hands tab action

The Hands side panel prefers labelled tabs, then icon tabs, then an overflow menu. It measured only on bar resize, tab
selection and action visibility. The preset menu's slot is appended to the bar and filled after that mount, which
changed none of those, so with a narrow panel the labels stayed and the preset icon was pushed outside the card. The
bar now also re-measures when a child is added or removed and when any action changes size.

## Dev snapshot and installed packages

The dev panel copies a workspace without its build caches by skipping folders named `build` or `builds` anywhere.
That also removed the published `build` folder of installed packages: `three` ships its entry file there, so every
app importing it failed in a snapshot with "Failed to resolve entry for package three", and a later install did not
repair the already present package. Inside `node_modules` those two names are now copied; the other cache names and
all build folders outside `node_modules` are still skipped.
