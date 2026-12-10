## Context

These are small, independent fixes collected in one change at the maintainer's request.

## Decisions

- **Snapshot plugin code follows the source.** The snapshot receipt records separate stamps for plugin code and plugin
  settings. Changed code is staged beside the snapshot, native builds are rebound, and the plugins folder is swapped in
  one rename; development settings are never overwritten, and only a settings change warns.
- **Runtimes are copied exactly.** The transient-entry filter applies only to workspace copies, never to prepared
  runtime generations, whose lock files are part of their recorded inputs.
- **Restart after Update waits for idle.** The client uses the server's existing only-when-idle restart request and
  polls while it answers busy, showing one notice. It never forces work to stop. Any other refusal reopens the dialog
  with a short line and Restart; a restart already done elsewhere stays quiet.
- **One action when Restart shows.** Close is hidden whenever Restart is visible; the corner close remains.
- **A started setup opens installing.** When Install was already pressed, the setup view starts in its running state
  with Cancel; a plan that needs a file returns to Choose file and Install. The audited bundle hash is re-pinned with
  unchanged identifiers.

- **Settings store only chosen values.** The save handler validates the submitted form and drops every value equal to
  its field's default. Existing files keep what they hold; a saved value equal to an old default stays until the person
  changes it, which is why the maintainer's own pinned tracker profile was reset by hand.

- **What a run uses comes from its status line.** The host already logs every provider status as a `[hands]` line;
  the panel matches each declared `inUse` pattern against that text and keeps the label in memory until it restarts.
  No ABI or host change is needed.

## Risks / Trade-offs

- Polling for idle can wait for as long as an app runs; that is intended, and the notice says why.
- Choosing a value that equals today's default does not pin it; a later default change applies. That is the intent.
