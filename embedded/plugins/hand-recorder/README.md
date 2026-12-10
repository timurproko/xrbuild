# Hand recorder

A core-owned embedded panel plugin. All core integration uses the published version-one plugin API and the browser host facade. Opening a page, Settings or Recordings starts no provider and creates no library/config file.

## Library and Settings

Open **Recordings** beside Jobs, Logs and Debug, or use its status-bar opener. With no recordings, only the standard centered **No recordings yet.** note fills the body; no transport is rendered. The trash action is disabled when empty, like Logs' Clear action, with tooltip **Delete** and accessible name **Delete selected recording**. Each flat row contains a name and time range. Clicking a name selects one recording, including with modifiers; its context menu offers **Rename**. The shared Apps name editor supports Enter/apply, Escape/cancel and focus-leaving commit. Blank names retain the previous name; names are trimmed and limited to 100 characters.

When recordings exist, one fixed strip holds position and non-destructive In/Out handles. Play/Stop have visible labels and no tooltip in either enabled state; no extra visible explanation replaces the tooltip. Polling preserves a held pointer's draft; release commits against the item/revision captured when the edit began, so another client's changes cannot silently retarget or overwrite it. Select a row before editing its range or using the toolbar Delete action. Deletion asks **Delete recording?**, identifies that recording by name and offers **Cancel / Delete**. Revision checks refuse stale changes; active-file guards protect a file in use. No row buttons, details, status chips or extra playback view are added.

**Settings → Hand recorder → Max clip duration (seconds)** uses ordinary plugin configuration: default **120**, range **5–600**, step **1**. The recorder validates an integer effective limit rather than clamping it. Explicit saves use standard config revisions and busy rules. A take will pin its limit at start; later settings apply to the next take.

**Approved scope:** this delivery provides neutral contribution slots and library/settings only. Record is disabled grey, with tooltip and accessible label exactly **Record**, and has no capture command or simulated progress. No availability explanation is rendered in its place. Header status captions have no repeating tooltip; app/provider detail or an actually clipped caption can still have a useful one. Raw native publication tap, capture wiring/saving/current-max feedback, Hands playback and managed-app playback are separate changes. Play and Stop remain unavailable; no separate player or recorded profile substitutes for them.

Panel-session closure is not a recorder error. The shared host pauses polling during closed/restarting sessions, backs off unreachable reads, and resumes through recovery/reload. Persistent background errors are reported once per episode, never once per poll; a failed reachable rename/delete/range action may still report once. The shared button-less **Session closed** modal displays only the panel origin URL, native Escape dismisses it, and the status-bar item can reopen it. When the panel answers again the page automatically reloads, without needing a Reload button.

## Private local storage

The server supplies the resolved integration home. The library uses only its `recordings` child, never a project repository, model-runtime home or browser-supplied path. Nothing uploads or copies recordings into an app/package/source export.

- `<uuid>.json`: immutable readable version-two provider-publication data.
- `<uuid>.meta.json`: version-one name, duration, In/Out, creation time and stable ID. A content hash is the edit revision; it is not written into the raw file.
- Partial/deleting/lock files are not completed recordings. Passive discovery never deletes or promotes them. A retained lock needs explicit investigation rather than automatic lock stealing.

The raw format declares `xrbuild-hand-session`, version 2, `panel-metres`, `provider-published`, `globalAdjustmentsApplied: false`, `windows-qpc-ms` and source/session/epoch provenance. Each observation retains its dedicated sequence, native capture/publish clocks and complete native frame: capabilities, joints, confidences, pinch/grab/palm evidence and zero-hand publications. It carries no playback-profile authority. Legacy readers/files are unchanged; there is no automatic conversion.

Inventory reads only bounded metadata, not entire raw clips. Atomic publication/replacement/deletion can invalidate a read between directory enumeration, stat and open; inventory retries at most three complete snapshots with 25 ms between attempts. Every attempt retains the same file/link/size checks; persistent invalid storage still refuses. Browser polls do not race their own pending writes, and a completed write forces a fresh read. Limits are 32 KiB per metadata file, 1000 completed entries and 4000 directory entries. Provisional capture ceilings are 512 MiB per raw file and 600000 observations; the streaming writer and its measured capture budgets belong to the separate capture change. Linked paths/files, malformed metadata, invalid IDs/ranges and stale revisions refuse without changing unrelated data.

## Owner tests

`pnpm test` with explicit `XRB_CORE`, `XRB_PLUGIN_API`, and `XRB_TEST_ROOT` tests storage and real standard config. Supplying `XRB_TEST_BROWSER` also tests the actual plugin on the core's declared HTTP test-server CLI in an isolated home, through `@xr-build/plugin-api/testing`'s public `withBrowser` helper. Its JSON/poses/identifiers are synthetic fixtures, never automatic product content or proof of native capture. Browser fixtures clean up their own server and home; they do not start devices.
