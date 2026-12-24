## Context

`runUpdate` updates the core checkout and the workspace separately. When the workspace is on a branch other than origin's default and holds uncommitted changes or commits missing from the fetched default, the workspace check refuses to switch and marks the outcome `recoveryBlock` (`uncommitted-work` or `local-commits`). That outcome has state `failed`, and the follow-up defers the workspace plugin build with "workspace source needs attention". Either one made the whole result `failed`.

A failed Update job never reaches `queueUpdateActivation`, which restarts the panel only after a done job whose result needs a restart, and only when `maintenanceActivity()` is empty (no app run, recording, plugin work or other job). The page then showed the failed result in the shared error dialog with Close, Retry and Restart.

## Goals / Non-Goals

**Goals:** Let an Update whose only problem is a workspace kept on its branch succeed, restart automatically when it changed core code, and tell the person why the workspace stayed without blocking them.

**Non-goals:** Change when or how Update keeps a workspace on its branch, touch that branch or its files, or change any real failure's dialog.

## Decisions

- **A kept workspace is not a failure.** `keptOnBranch` in `update-result.ts` names a `failed` outcome with a `recoveryBlock`. `runUpdate` leaves those outcomes out of its failure test, and `unfinishedSteps` leaves out the workspace plugin build that such an outcome defers. Any other failed or deferred step, and any other failed repository, still fails the Update. The repository line and the deferred step stay in the result for Details and the job log.
- **The existing restart path carries the restart.** The job ends `done` with `restartRequired`, so `queueUpdateActivation` restarts the panel under the same rules as any Update: at once when idle, otherwise after the app run or recording, with the "Update installed" notice during a live session.
- **One page module owns the notice.** `ui/features/console/update-notice.js` builds the notice from a done Update job: the server's own sentence before its recovery instruction ("Branch x has uncommitted changes and was left in place"), plus "Workspace plugins were not rebuilt." when that build was deferred. Details opens the shared error dialog with Close only, listing every repository's full revisions and the deferred step; it leaves out the restart line, because the panel restarts by itself.
- **Logs gets the same text.** The page posts the notice to `/api/activity` as a `panel` warning. The page that loads after the restart adds that entry to its console directly, because its first activity read and its event stream can both miss a line posted between them.
- **The notice is carried across the restart in session storage.** The activity history and job list live in the panel process, so the restart clears them. The page that started the Update keeps the notice in `sessionStorage` for 30 minutes, long enough to outlast an app run the restart waits for, and shows it once on the next page load or resumed page.
- **The progress dialog takes the success path.** The dialog treats a kept workspace as no refusal, so it closes for the automatic restart, or reads Already up to date when nothing else moved.

- **Retry only where it can help.** `updateRetryHelps` in `ui/features/console/rebuild-dialog.js` reads a failed Update's result: with a kept workspace and no other refused repository, conflict, unfinished step or request error, the attention dialog gets no Retry. Pressing it ran the same Update, which kept the workspace again and reopened the same dialog until the page was reloaded. A panel from before this change still reports this case as a failure, so the page that loads its files first still needs this.

## Risks / Trade-offs

- The terminal `update` command now exits with success when only the workspace was kept. Its printed result still names the branch and the recovery steps.
- A person who closes the tab before the restart sees the notice only in that tab's session; Logs on the new panel has it only when a page showed it there.
- The first Update after this change runs the old code and can show the attention dialog once more.

## Validation

Git fixture tests run `runUpdate` with real repositories: a workspace kept for staged, untracked, unmerged-branch and unmerged-default work now succeeds with the notice's exact sentence and unchanged files; a core change with a kept workspace reports `Updated, restart needed` with a restart requested; and a core conflict with a kept workspace still fails with the core message. A Chrome browser test starts Update from the Apps page with a kept workspace, idle and during an app run, and checks that no attention dialog opens, the panel restarts once (after the run stops), the reloaded page shows the notice with Details, Logs lists it and the workspace branch, head and status are unchanged. A browser test shows an older panel's real kept-workspace failure in the attention dialog with Close only, with Close and Restart when core changed, and with Retry when a core fetch failure sits beside it. Another runs three Updates in a row from the Apps page with nothing new and a kept workspace: each reads Already up to date with Close and the notice, and no attention dialog opens.
