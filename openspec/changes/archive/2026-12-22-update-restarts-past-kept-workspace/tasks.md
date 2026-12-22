## 1. Update succeeds past a workspace kept on its branch

- [x] 1.1 Leave a workspace kept on its branch, and the plugin build it defers, out of the Update's failure test and title.
- [x] 1.2 Treat that workspace as no refusal in the progress dialog, so the panel restarts automatically after core changes.
- [x] 1.3 Cover kept workspaces, core changes past them and core refusals beside them with Git fixture tests.

## 2. Notice for the kept workspace

- [x] 2.1 Show a dismissible warning notice with Details for a done Update that kept the workspace, and add its text to Logs.
- [x] 2.2 Carry the notice across the Update's restart and show it once on the reloaded or resumed page.
- [x] 2.3 Cover the restart, the notice, Details, Logs and the untouched workspace in a browser test, idle and during an app run.
- [x] 2.4 Describe the notice in the README and the private workspace guide.

## 3. No Retry for a workspace kept on its branch

- [x] 3.1 Leave Retry out of Update needs attention when a failed Update's only problem is a workspace kept on its branch, keeping Close and any Restart.
- [x] 3.2 Cover that dialog with an older panel's real kept-workspace result, and a core fetch failure beside it that still offers Retry, in a browser test.
- [x] 3.3 Cover repeated Updates with nothing new and a kept workspace on the Apps page: each reads Already up to date with Close and the notice, never the attention dialog.
