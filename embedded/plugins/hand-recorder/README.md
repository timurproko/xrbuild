# Input recorder

A core-owned embedded panel plugin. All core integration uses the published version-one plugin API and the browser host facade. Opening a page, Settings or Recordings starts no provider and creates no library/config file.

## Library and Settings

Open **Recordings** beside Jobs, Logs and Debug, or use its status-bar opener. With no recordings, only the standard centered **No recordings yet.** note fills the body; no transport is rendered. The trash action is disabled when empty, like Logs' Clear action, with tooltip **Delete** and accessible name **Delete selected recording**. Each flat row contains a name and time range. Clicking a name selects one recording, including with modifiers; its context menu offers **Rename**. The shared Apps name editor supports Enter/apply, Escape/cancel and focus-leaving commit. Blank names retain the previous name; names are trimmed and limited to 100 characters.

When recordings exist, one fixed strip holds position and non-destructive In/Out handles. Play/Stop have visible labels and no tooltip in either enabled state; no extra visible explanation replaces the tooltip. Polling preserves a held pointer's draft; release commits against the item/revision captured when the edit began, so another client's changes cannot silently retarget or overwrite it. Select a row before editing its range or using the toolbar Delete action. Deletion asks **Delete recording?**, identifies that recording by name and offers **Cancel / Delete**. Revision checks refuse stale changes; active-file guards protect a file in use. No row buttons, details, status chips or extra playback view are added.

**Settings → Input recorder → Max clip duration (seconds)** uses ordinary plugin configuration: default **120**, range **5–600**, step **1**. The recorder validates an integer effective limit rather than clamping it. Explicit saves use standard config revisions and busy rules. A take will pin its limit at start; later settings apply to the next take.

**Current stage:** the library/settings, typed storage, sole-reader backend scheduler and current standalone Hands playback transport are delivered; capture source/lifecycle/UI wiring remains separate. Record is disabled grey, with tooltip and accessible label exactly **Record**, and has no capture command or simulated progress. No availability explanation is rendered in its place. Header status captions have no repeating tooltip; app/provider detail or an actually clipped caption can still have a useful one. Raw native publication tap, capture wiring/saving/current-max feedback, managed-app playback remains separate. Play requires the acknowledged current standalone Hands target and selected clip; Stop releases replay, not acquisition. No separate player or recorded profile substitutes for this transport.

Panel-session closure is not a recorder error. The shared host pauses polling during closed/restarting sessions, backs off unreachable reads, and resumes through recovery/reload. Persistent background errors are reported once per episode, never once per poll; a failed reachable rename/delete/range action may still report once. The shared button-less **Session closed** modal displays only the panel origin URL, native Escape dismisses it, and the status-bar item can reopen it. When the panel answers again the page automatically reloads, without needing a Reload button.

## Private local storage

The server supplies the resolved integration home. The library uses only its `recordings` child, never a project repository, model-runtime home or browser-supplied path. Nothing uploads or copies recordings into an app/package/source export.

- `<uuid>.json`: immutable readable v2 hand data or v3 typed input tracks.
- `<uuid>.meta.json`: version-one name, duration, In/Out, creation time and stable ID. A content hash is the edit revision; it is not written into the raw file.
- Partial/deleting/lock files are not completed recordings. Passive discovery never deletes or promotes them. A retained lock needs explicit investigation rather than automatic lock stealing.

The raw format declares `xrbuild-hand-session`, version 2, `panel-metres`, `provider-published`, `globalAdjustmentsApplied: false`, `windows-qpc-ms` and source/session/epoch provenance. Each observation retains its dedicated sequence, native capture/publish clocks and complete native frame: capabilities, joints, confidences, pinch/grab/palm evidence and zero-hand publications. It carries no playback-profile authority. Legacy readers/files are unchanged; there is no automatic conversion.

Inventory reads only bounded metadata, not entire raw clips. Atomic publication/replacement/deletion can invalidate a read between directory enumeration, stat and open; inventory retries at most three complete snapshots with 25 ms between attempts. Every attempt retains the same file/link/size checks; persistent invalid storage still refuses. Browser polls do not race their own pending writes, and a completed write forces a fresh read. Limits are 32 KiB per metadata file, 1000 completed entries and 4000 directory entries. Storage ceilings are 512 MiB per raw file and 600000 aggregate events. The bounded writer/reader below implement storage only; actual source capture/lifecycle and the Record button remain a later slice. Linked paths/files, malformed metadata, invalid IDs/ranges and stale revisions refuse without changing unrelated data.

## Typed storage API (capture foundation)

The contained `input-recording-reader` export resolves to **the single** `input-reader.mjs` used by capture and playback. `await openRecording(absoluteFile)` preflights a bounded ordinary single-link immutable file before returning `{header, tracks, hash, stats, events, checkpoint, close}`. Always close the reader, and finish/cancel its one async iterator before closing. `events({trackIds,fromMs,toMs})` merges selected tracks by offset/global clip sequence without changing the clip duration. Late ranges use the sparse byte indexes instead of parsing history from the start; the starting index is strictly before the requested offset so equal-time groups retain their entire order. Legacy normalization retains original source sequence and provider version when indexed. `checkpoint(trackId,positionMs)` returns silent state plus its offset; replay the intervening transitions silently, never old text or actions. Selection/adoption/ACK/pacing belong to the playback coordinator, not this file reader.

New raw identity is `xrbuild-input-session` v3: one duration/integrity/timeline plus <=16 separate typed track event arrays. Schemas are `provider-hands-v1`, `app-mouse-v1`, `app-keyboard-v1`, version 1. Each event preserves track/global/source sequence, active `offsetMs`, original clocks/uncertainty, origin and checked data. Hands wrap unchanged v2 sample/frame data; old v2 files normalize to one hand track without rewriting bytes. No settings/profile authority. Empty tracks and finalized incomplete verified prefixes are valid; journal directories are not recordings. Sidecar v1 ranges/duration remain **seconds**.

Each track declares source/epochs, capture fidelity, units, clock mappings, explicit known/unknown initial state and event/state/text bounds. Checkpoint/gap/focus/cancel/clock-segment events preserve state/evidence. Mouse is absolute surface input (no pointer lock); keyboard separates physical transitions and text transactions. Text has a monotonically increasing `transactionSequence`, transaction ID, intent/character/composition/commit/cancel phase and a single native-default or committed-edit route. It deliberately includes delivered app typing (including secure fields), never field snapshots or independent clipboard reads. Payloads must not enter logs, packages or exports.

Bounds: 512 MiB raw, 600000 aggregate events, 16 tracks, 16384 sparse index entries, nesting 32, 128 KiB descriptor per track; hand event <=2 MiB, mouse <=16 KiB, keyboard <=128 KiB/text <=64 KiB, state <=256 items (track bounds can be lower). The reader keeps only byte/timing frontiers per track and at most two decoded payloads globally; it pins file identity/stat/hash and refuses mutation. Unknown fields/versions, malformed tails, lost sequences without gap evidence, invalid clocks and replay/derived origins refuse. Storage imports do not acquire input or enable Record/Play/Stop.

## Backend replay scheduler

`playback.mjs` consumes only the selected component's declared `input-recording-reader` export through the
published plugin API. Library UUID/revision paths, metadata seconds versus verified header milliseconds,
reader identity/hash and every admitted normalized envelope are checked before adoption. The scheduler has
no parser or index. Raw v2 normalization belongs to the reader; original bytes/settings are never rewritten.
Finalized incomplete integrity remains incomplete after Stop/Out. Only the authenticated currently running
standalone Hands target is selected; no provider is started and no track/target chooser is added.

The complete hands/state bridge preserves both source and track epochs, original clocks, bounded initial
state/fidelity/clock mappings and full observations (including signed zero/empty hands). Multiple/unknown
clock mappings never become one invented offset. Checkpoint/focus/cancel/clock-segment and explicit gaps
keep clip/track order on the same global credit. Only non-activating negotiated boundary metadata is accepted;
cleanup cannot impersonate a physical observation. Other tracks are reported unsupported. Any target-supported
kind/mode/state/budget lacking a lossless bridge refuses the whole set before the gate changes; this is not a
native mouse/typing normalizer. Larger storage descriptors/events are refused, never truncated to transport.

One pending delivery and one next-event look-ahead pace against the common broker state/clock. Empty tails
are declared, not guessed; unknown due progress buffers rather than dropping/catching up. An uncertain receipt
is reconciled by exact committed sequence, never blind resend. A replacement cancels unsent work and settles
its one reader iterator before checkpoint lookup/new iteration/close. Hand history is causal one second,
2,000 observations/five wall seconds; no application state or historical action is replayed.

The active library pin covers preflight and cleanup. File IO closes before final-tail dispatch or explicit
source release; a seek after a known closed tail reopens only the same verified hash. Shared broker activity
excludes capture until actual input cleanup/resync. Unverified cleanup remains busy. Owner abort delegates
lease cleanup to that core authority while still closing owned iterator/reader work. Range changes alter the
ACKed session range immediately, but revision-checked metadata publication waits until the active pin clears;
other rename/delete/edit operations cannot invalidate an in-use raw file. Stop retains position and acquisition;
explicit Play at Out restarts In and retains target Pause. The existing strip follows these ACKed states independently of its visibility. Opening/selecting never auto-Plays; held edits survive polls and cannot retarget a newer selection.

## Writer API and durability

`await createCaptureWriter(home,{tracks,maxDurationSeconds,latenessMs})` returns `id`, `generation`, `status`, synchronous `enqueue(candidate,ingressOrdinal)`, asynchronous `advanceWatermark(ms)`, `checkpoint(activeMs)`, `finish(durationMs,reason,name)` and `abandon()`. Candidate is the checked event **without clipSequence**; writer assigns that sequence in `(offsetMs,ingressOrdinal)` merge order. The caller must advance a monotonic watermark at active-now minus the pinned lateness allowance (default 100 ms). Events at/behind it fail the take. Enqueue never waits for disk/network and returns false with a terminal status on invalid input/overflow/lateness. Exhausted capacity and the 16-track limit are checked before copying. A bounded structural/encoded-size pass rejects oversized strings/arrays and accessors without serializing them; only schema-valid events that fit remaining byte/count capacity receive an owned copy. No source/device is opened. Future lifecycle code owns the independent active-time Max timer/Pause handling; no renderer timer is used here.

Queue bounds are 256 records/8 MiB; total raw <=512 MiB/600000 events. Limits can be lowered, never raised. `checkpoint` declares a verified watermark, syncs journals and persists a bounded generation manifest; the lifecycle owner must call it at least once per active second to bound unsynced crash loss. A storage error can leave only that last checkpoint recoverable. `finish` is exactly one shared promise, validates positive active duration and the frozen maximum, stops admission and streams separate track arrays. Metadata is the visibility commit after validated/synced immutable raw publication. No two-file atomicity is claimed. File sync is mandatory; directory sync is attempted where supported (Windows can refuse it); sudden power-loss durability is not certified. Unknown library locks/foreign UUID files are never replaced. Inside the library lock, an orphan/conflicting sidecar refuses before raw publication. Retries reconcile sidecars only with proven matching raw identity/publication phase, creation time and immutable duration; legitimate later name/range edits are retained. Failed operations retain journals for explicit recovery; `abandon` releases the owner but never publishes a row.

Measured synthetic fixtures: 1000 mouse observations over one second, queue peak 100 records / 54904 reserved encoded bytes when drained every 100 observations; one complete 255-hand event encoded to 952754 bytes. These are storage capacity measurements, not hardware cadence or callback-overhead evidence. Real typing/motion never belongs in test fixtures/logs/exports.

## Explicit partial recovery

Run `node embedded/plugins/hand-recorder/recover.mjs --home <integration-home> --id <uuid>` only as an explicit maintenance action. It checks the take generation/owner and acquires its own exclusive recovery lock; it does not steal unknown library/recovery locks. Live or reused local PIDs refuse even if their recorded start identity differs. Missing/remote owner proof refuses by default. After independently stopping the recorded owner, an explicit `--offline-generation <exact-generation>` can acknowledge unverifiable ownership for that generation only; the confirmation is retained in the private manifest. Never use it to take over an active recorder.

Recovery uses only the manifest's synced checkpoint and the last checksum/schema-verified **global contiguous prefix**. Original per-track verified byte frontiers survive the global merge and cap all later scans; a checksum-valid but schema-invalid tail cannot re-enter assembly. Unsynced/torn tails never become a clean clip. A recovered prefix is structurally final v3 with `complete:false`, an explicit reason and positive verified duration; original clocks/events remain, and no key-up, empty hand or text edit is invented. Zero usable duration refuses without a library item. A clean immutable raw already published before metadata failure resumes that exact hash, not a rewritten partial. Repeated recovery returns one UUID/row, preserving any later legitimate metadata edits. Journals remain for deliberate diagnosis/cleanup; opening Recordings never recovers or deletes them. An unknown lock or mismatched hash requires manual investigation, not automatic time-based stealing.

## Owner tests

`pnpm test` with explicit `XRB_CORE`, `XRB_PLUGIN_API`, and `XRB_TEST_ROOT` tests storage and real standard config. Supplying `XRB_TEST_BROWSER` also tests the actual plugin on the core's declared HTTP test-server CLI in an isolated home, through `@xr-build/plugin-api/testing`'s public `withBrowser` helper. Its JSON/poses/identifiers are synthetic fixtures, never automatic product content or proof of native capture. Browser fixtures clean up their own server and home; they do not start devices.
