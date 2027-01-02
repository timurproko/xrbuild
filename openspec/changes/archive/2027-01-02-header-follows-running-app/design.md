## Decisions

- The Apps page reads which app runs from its run state, the same state the list dot and the status already follow, and ignores Debug's background scene as the other pages' header does. No server route or launch step changes.
- The header's run button stops the running app when it is not the selected one; when it is the selected one, or nothing runs, the press goes to the existing Play and Stop handling unchanged, so its double-press guard and Build and Publish run pins keep working.
- The running app's name comes from the run state, or from the app list while the page's own Play is still waiting for the panel's answer. It appears only in the Stop and status tooltips, as on the other pages.
- A selected app's Start blocker is read only when nothing runs, so no blocker of the selected app, including a missing prerequisite, can disable the running app's Stop.
