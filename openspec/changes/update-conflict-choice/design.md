## Approved interaction

Follow the approved XR2-875 real-component prototype: a 660 px dialog with compact Files and Log tabs, a fixed 270 px content region, 20 px below the tab line and scrollable file rows. Files shows warning rows with filename, folder and View changes. A single file's diff replaces the list inside the same region; Hide changes restores the list position and focus. Diff lines wrap, use error and success tints, and can be copied. Log displays the complete job log in the same-sized region. Tabs support arrow keys. Many files and long diffs scroll without moving buttons.

The held state titles the file count and describes the core result and preserved workspace copies. Secondary Cancel keeps local copies and does not update; primary Update backs up the files and continues. Close and Escape act as Cancel. Short button tooltips explain their effects; there is no repeated message tooltip or success icon. An open Update progress window becomes this dialog; otherwise Details opens it, and the marked Update item reopens it while held. Clean updates need no conflict choice. Retain the Logs entry.

During Update, show the current step, disable both actions and explain that copies are saved before changes. The completed state shows updated rows and their backup-to-current diff, the complete log, the backup ref, and Close. The Update mark clears. No in-app backup list or restore is added.

## Backup and recovery

Before modifying a held file, recheck content hashes against the held marker. Replan and redraw on a mismatch. Build a commit using a temporary index, leaving the real index untouched, with HEAD as parent, held copies in its tree, discarded-path trailers and a target trailer. Create a hidden ref under the existing backup prefix before modifying any file. Log the ref and a restore command. Take origin's version only for the held paths, preserving the normal journaled checkout and its recovery ref; then finish normal Update follow-up work. Handle both merge conflicts and unsaved-edit conflicts. Never automatically delete or push the backup. Document listing, restoring and deleting refs for an agent.

When fastForward returns held, log before, attempted landing, behind and the edited-file set used by planWorkingCopy in one line, including when a plan was not reached.

## Delivery

Add held and updated real-component samples to Design, document the diff modifier, update the control-panel specification and private-workspace instructions. Cover both hold paths, backup-before-write, index preservation, restore and interrupted recovery in Git fixtures, plus dialog interaction in Chrome. Show each built state beside the approved prototype before merge and name differences.
