## Why

A person who keeps the workspace on a working branch with uncommitted changes gets the same "Update needs attention" dialog after every Update. Update already does the right thing with that workspace: it leaves the branch and its changes alone. But it counts that as a failed Update, so the panel does not restart to load new core code and asks for a Restart click instead. Every Update ends with a blocking dialog that asks for nothing the person needs to do then.

## What Changes

- A workspace that Update keeps on its branch to protect uncommitted changes or commits missing from the remote default branch no longer fails the Update. Its workspace plugin build waits for a later Update without failing this one.
- An Update that changed core code in that case restarts the panel by itself, like any successful Update: at once when idle, otherwise once the app run, recording or other panel work ends.
- The panel reports the kept workspace in a dismissible warning notice instead: the branch and why it stayed, whether workspace plugins were rebuilt, and a Details button with the full revisions and recovery steps. The same text is added to Logs.
- The notice is shown again on the page that loads after the Update's restart, so the reason is still there when the panel comes back.
- Update needs attention no longer offers Retry when its only problem is a workspace kept on its branch, as a panel from before this change still reports it: Retry would run the same Update into the same dialog again. It keeps Close, and Restart when updated code waits to load.
- Real failures still fail the Update and keep the attention dialog: a core that cannot update, a workspace that cannot fetch, conflicts, diverged branches and failed preparation or builds.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Update treats a workspace kept on its branch as a notice rather than a failure, restarts automatically after core changes in that case and shows the notice before and after the restart.

## Impact

People who keep local work in the workspace stop seeing the attention dialog after Update, and the panel restarts on new core code on its own. The workspace stays exactly as before: Update still never switches, stashes or resets it. The terminal Update command now exits successfully in this case and prints the kept workspace in its result. The first Update after this change still runs the previous code, so it can show the dialog one last time.
