# Hands

When no app runs, `/hands/` edits workspace hand presets: a skeleton provider, optional desktop hand-mesh selector,
SDK hand view and grouped adjustments for the selected preset. While a managed app runs, Hands uses a temporary editor
initialized from that app's launch snapshot, regardless of which preset was selected here. The preset control remains icon-only,
with the same size and tab-row positions as idle, but disabled with tooltip **Locked while app runs**. Its accessible name
identifies the active launch preset and app; no preset-name text is appended beside the icon.
No extra header indicator is shown. All Hands tabs reflect the run's values, not the previously selected editor preset. It opens without optional hand tools.
Choosing Skeleton provider saves silently for the next app launch; a failed save retains the choice with an inline retry.
The sidebar omits routine source status/guidance. Viewing this page never starts hardware.
View offers Grid, Axes and Object; Reset restores the default hand workspace. There is no monitor frame or resolution selector.
Start/Stop sits above Skeleton provider. Rejected observations keep a visible diagnostic line with value kind, joint index and count; report that line if real tracking fails. Stalled clears hands/holds after 250 ms and shows -- tracking fps; fresh input resumes, or ten seconds without fresh usable input ends the owned session. Start returns only after worker teardown and ownership release. If cleanup cannot be verified, Retry cleanup replaces permanent Stopping rather than pretending the camera is free. See [session ownership and deadlines](hand-provider-sessions.md).

The former diagnostic and legacy hand-tracking page routes are removed (404, no redirects).
There is no generated preview, local fixture, fixture interaction target or laboratory navigation.
Synthetic remains an ordinary installed provider choice, never a fallback. In Apps, **Settings → General → Input** labels
the option Hands; its saved value remains `hand`, so existing app settings stay compatible. Where the Run platform cannot
use the chosen tracker, Input does not list Hands. The saved choice stays for a platform that runs it, and Run starts
without hand input, saying why once in its log.

## Between tracker poses

The page draws at its own rate, so most draws fall between two tracker poses. The SDK filter (`packages/runtime/src/hands.ts`)
fills that gap and measures what it needs from the stream: the capture interval of each hand and the delay from a camera
frame to its pose arriving on the page. Tracking at 26 to 32 fps with a page beside it gives a delay of 35 to 61 ms, longer than
the old fixed 50 ms look-ahead, which made a fast hand stop and then jump.

- **Predict** (the `gaps` default): the newest pose is extrapolated at its velocity. The look-ahead keeps its speed until the next
  pose is half an interval overdue (measured delay plus 1.5 intervals, never below 50 ms), then fades out over one interval; the
  limit is the delay plus 2.5 intervals, at most 150 ms. At tracking 60 fps the window is the same as the old 50 ms limit.
  The Smoothing layer, which predicts in place of this filter, carries each pose from its capture to the draw at the estimated
  velocity, and on from the draw by its **Prediction** share of the display lead (so 0 draws where the hand is when the frame
  is drawn). It carries a moving hand at least as far as this window allows and no further than its estimate is certain of.
- **A new pose glides in.** While a hand accelerates, each pose puts it further along than the look-ahead drawn before it. Applied
  at once, that correction landed in the one draw after the pose and the draw between two poses moved little, so at tracking
  28 fps a fast hand advanced in short and long steps and looked stuck. A pose now moves each drawn joint from where the last
  draw showed it to the pose's own look-ahead over one tracker interval, or over three at tracking 50 fps and above. There a
  60 fps page draws about once per pose, so over one interval the next draw carried the whole correction and a hand tracked
  at about 60 fps moved in small, constant jumps, more so with the 69 ms display lead below. Over three, each pose's glide
  takes over from what is left of the one before; a moving hand trails about 2.5 mm more. Slower tracking keeps one interval,
  where three would trail by about 6 mm more. The glide covers at most twice the joint's own movement since the previous pose,
  so a hand that stopped still ends its look-ahead at once. It needs a draw within one interval before the pose arrived, so a
  page that draws slower than the tracker shows some poses at once. Pinch and grab events still carry the pose as captured.
  The Smoothing layer, which predicts in place of this filter, glides its own new poses by the same rule.
- **Interpolate**: the hand is drawn one tracker interval late, blended between the last two poses. The newest pose is held when the next is late.
- A hand missing from the newest pose (coasting) keeps its look-ahead and fades it out over one tracker interval, instead of stopping at once.
- Timers count time, so they behave the same at any tracking fps: velocity restarts after 100 ms without a pose, pinch and grab
  start or end after the distance or curl has stayed past its threshold for 8 ms of capture time, and the Smoothing layer's
  joint gate lets a consistent joint recover after 30 ms.

### To the time the frame lights the panel

With no correction layer, a draw samples the hands at its own time with the default 8 ms lead, as the Hands view does: the
newest pose is extrapolated 15 to 23 ms past capture. Guessing to the moment the frame lights the panel (65 to 83 ms past
capture) took its speed from differences of successive noisy poses and magnified the tracker's own noise: replaying check 10
wrists, the moving wrist shook 7.5 mm (default present) and 5.9 mm (next-refresh present) against 2.9 and 2.6 mm at the draw
time, at about 50 ms more delay. The replay test in `packages/sdk/test/hand-steps.test.ts` keeps the no-layer moving jitter at
that level.

With a correction layer such as Smoothing, which predicts in place of the SDK with its own model, each draw predicts the hands
to the moment its frame lights the panel and the layer receives the display lead. On a desktop app the host
measures the delay from each page frame's copy to the vblank that first showed it and sends it to the page; the page adds its
own share, from the frame's hand sample to the host's copy of that frame, and 8 ms of scan-out (the display lead, at most
150 ms). On a PC with a 3D display and the browser's 60 Hz timer that is about 69 ms: 5 ms of drawing, about 22 ms until the
browser painted the frame and about 33 ms until the vblank. The late-pose window above (where the look-ahead starts to
fade, where it stops and its 150 ms ceiling), the fade of a coasting hand and the glide all move later by the lead beyond
8 ms, so they still act at the same page times. With the Smoothing layer on, the
sample time it predicts to already includes the lead: in a replay at a 69 ms lead, a hand at 1 m/s tracked at 60, 30 or 26 fps with
poses 25, 40 or 61 ms late is drawn within 2 mm of where it is when the frame lights the panel.
Until the host has measured 8 frames, and in a browser or with an older
host, the app's `displayLatencyMs` (8 ms by default) is used. A WebXR headset predicts its own hands and eyes. A 3D
display's eye poses are predicted to the same time (see [debug.md](debug.md#display-lead)).

Hand mesh plugins read only the final filtered skeleton, so they follow whichever of these is active without knowing about it.
The replay tests (`packages/sdk/test/hand-gap.test.ts`) resample `rig-2026-10-08.hands` to tracking 30 and 26 fps and check that a wrist
moving faster than 0.4 m/s never repeats a pose between draws, that a stop overshoots under 1 cm, and that at tracking 60 fps a
measured delay leaves the drawn hand unchanged; given a 69 ms display lead directly, a hand at 1 m/s is drawn within 0.5 mm of where it is
when the frame lights the panel. `packages/sdk/test/hand-steps.test.ts` replays the recording with a PC's own camera arrivals and
draw times (`pc-timing-2026-12-22.json`, camera view on, passes of 15.2 ms, tracking about 59 fps) at a 69 ms lead, and checks that
under 45% of the draws step under half or over 1.5 times the hand's own step (64% over one interval), with a step error under
6.5 mm and the wrist trailing under 12 mm. It checks the same with the Smoothing layer on, told the 69 ms lead: about 42% of
its draws step unevenly, where applying each new pose at once left 47%. With passes of 32 and 38 ms (tracking about 31 and
26 fps, as when the tracker shares the GPU with the page) it checks that the Smoothing layer's wrist trails no more than
1 mm beyond the SDK filter's: about 10 and 12.5 mm against 11.5 and 14 mm, where stopping at Prediction trailed 14 and 20 mm.

## Post-processing

The Mesh tab also offers one independent **correction** layer before mesh. Remove it for Off (the default), or
choose an available module and use the same layer on/off, settings and Retry controls as mesh. Experimental
refiner is available immediately, explicitly opt-in and capture-only (`pre-filter`); its presence is not a quality
recommendation. Other modules declare whether they own smoothing/prediction, retain SDK filtering with final
fixed-length restoration, or (core only, the Constraints layer) run after the filter on the final joints at capture and on
every shown frame; no extra smoothing or timeout controls are exposed. Saved correction/settings belong
to the selected preset when idle; while controlling an app they are temporary run-only overrides. Both reach
the same shared pipeline in Hands and compatible managed live apps, including
Launcher children. Opening Hands starts no corrector or device; saves stay quiet and failed processing uses the
existing layer state/Retry while raw input continues. Older consumers require rebuild/relaunch rather than falsely
acknowledging correction. See [module contract](hand-correction-plugins.md). Raw recording/replay and portable
correction snapshots are deferred; raw formats remain unchanged and replay stays correction-off. Build packages and native exports currently omit correction and explicitly report that the packaged app runs without it; correction does not disable Build. Embed controls app content only and does not change tracker/CPU mesh inclusion. See [delivery prerequisites](delivery-prerequisites.md).

Post-processing appears below Skeleton provider only when at least one mesh plugin is installed; otherwise its entire root is hidden, including its heading and empty state, without clearing stored settings. When visible, the selector offers None or an installed mesh plugin, with its settings and status underneath. Committed changes reach the active Hands session or compatible managed desktop app asynchronously; they do not save unfinished adjustment inputs. Selection/settings belong to the selected preset when idle; while controlling an app they are runtime-only overrides. Saved, processor-applied and actually drawing generations are distinct. Older app bundles may require rebuild/relaunch.

A selected plugin adds only a mesh from the final processed skeleton, never changes input/gestures/interaction, and runs for explicit Hands sessions and desktop apps launched from this panel. The Hands viewport dispatches its final sampled SDK pose after interaction and draws through the same SDK mesh visual as apps. Geometry changes, acquisition loss and retired settings fence old mesh; Stop/page disposal closes its client and releases GPU geometry. After its first valid fit, mesh stays rendered for the sampled skeleton's visible lifetime through missing/late output, coasting, weak palm support and transient exchange errors. It follows current wrist placement without refreshing original fit age; old finger articulation can lag during a stall. Actual sampled loss or explicit layer/session/configuration retirement clears it, and Joints/Bones switches still govern skeleton visibility independently. See [visibility tracing](hand-mesh-visibility.md). Mesh uses opaque, single-sided lighting and the existing bone colour; Skeleton opacity affects only the skeleton. Joints and Bones never automatically hide mesh or one another. Hosted offline packages freeze the chosen layer, settings and declared redistributable runtime; browser previews and published web builds remain skeleton-only. No processor or model is bundled by default; see [plugin setup and contract](hand-mesh-plugins.md).

The right sidebar fits the active tab's content instead of filling the viewer's height, retaining bounded scrolling for long tabs. In fullscreen the view fills the screen and the sidebar starts hidden on every entry; the sidebar button at the top right of the view shows it floating over the view's right edge, where its settings and menus work without leaving fullscreen, and hides it again. When the shown sidebar is tall enough to reach the Display card, the card sits to its left instead of behind it. Like the view's toolbar, run control and Display card, the shown sidebar fades out when the mouse rests for a moment and returns on any mouse or key input; it stays while the pointer is on it, one of its text fields has focus or a menu is open. Missing-provider app launch validation appears as a non-blocking toast with an Open Hands action; launch stays blocked until a provider is selected.

When a correction layer is on, the existing viewport Display box additionally offers **Raw skeleton** (off by
default). It draws the matched provider capture faintly behind the corrected hand with the same size/offset and
scene mapping. This is a capture-reference overlay, not physical ground truth or a second predicted pose. It is
browser-local and drawing-only: it does not change gestures, interaction, mesh input or saved appearance. It clears
on bypass, stale/empty input, reset and Stop; it is not shown for retained replay.

## Presets and app settings

The sliders-style Presets icon appears on Setup, Transform, Display and Mesh, but not Log. It opens the shared preset menu used by Debug, with a compact inline name editor and Apply/Cancel icons. The menu lists added presets, not the permanent base settings. Presets can be dragged into order (or moved with Alt+Up/Down); the first listed preset is the implicit app default. The base settings remain editable and cannot be renamed or deleted. Add preset copies the selected values and selects the copy. Right-click a
named preset to Rename, Duplicate or Delete. A rename keeps its stable id.
Reset to defaults resets Transform, Display and the chosen Mesh layer's settings, retaining its provider and layer.
Editing or resetting a named preset works in Custom; the named preset keeps its saved values until **Save preset…** is used. A selected named preset has a check at the right edge. Preset management is unavailable while driving an app, so tuning cannot accidentally modify a preset. The empty Mesh tab reads “No plugins installed.” Presets saved by older versions in this browser are
imported once into the workspace; successful import removes the browser copy, and duplicate names get a number.
Other browsers connected to the same workspace see the same presets and selection.

An app whose Run platform runs its hands has a **Hands** section in its Runtime card (Desktop, and Browser when the chosen
tracker runs there). Headset has a **Hands** tab in its platform card while Hands is ticked in Input; it lists the same presets. Its gear opens the Hands adjustments dialog. The dialog's sliders icon is disabled while
its presets first load. It then opens the Hands preset menu unless the app is running. The sliders icon in the Runtime
header opens Run presets instead.
Every app with that section has **Settings → Hands → Preset**. Its choices exactly match the names and
order in the Hands preset menu, with no separate Default entry. The choice is disabled while that app runs. It is part
of the app's Run settings, by the preset's id, and so of its Run presets. An app that never chose one shows and uses the first listed Hands preset,
without saving it. A deleted choice stays, shown as **Deleted preset (not available)**: Run, Publish, Build and Export are refused
until another preset is chosen or the hand is turned off, and nothing takes its place. Only an actual selection change saves a new id. With no added presets, the dropdown is disabled with
“No presets”; the existing editable base profile remains the runtime fallback without becoming a selectable list entry.
In Apps, the preset status chip follows the tracker for that app and launch preset. It shows green **Running** while the tracker reports frames, even if the app is still stopping, and returns to **Ready** after tracking stops. Tracker startup and errors are shown without hiding any preset or mesh diagnostic.

Run, Publish, Build and Export resolve the app's preset once, when they are started. Editing or deleting the preset while
the action waits or works does not change it. During a managed run,
Hands shows that run's current values instead of editing the workspace's selected preset. Transform and drawing settings,
mesh layer add/remove/on/off, and plugin-declared settings (including quality and processing device) reach the owning run
without writing either preset or project settings. Mesh preparation can take time and retains its acknowledgement-based status.
The viewport DISPLAY skeleton/mesh switches also control app drawing independently; mesh color and brightness reach its standard
mesh visual. These drawing edits do not change acquisition, gestures or saved appearance, and are not saved as browser preferences.
Stopping, failure or replacement discards overrides and pending run-bound drafts; Hands returns to its selected preset and the
next launch starts from the saved app preset again. Late messages cannot target another run.

A tracker that works only on the desktop cannot run in a browser:
- **Run on Browser**, built or with the Dev server, opens without hand input, and its log says why once. No browser hands are
  used instead.
- **Publish** for an app on Desktop or Browser still goes out, with Hand off in the published page and one line in the log that
  says why. The app's inputs and its Hands preset stay as they are.
- **Headset** uses the headset's own hands, never a desktop tracker. Its Hands tab picks a Hands preset whose appearance, drawing and correction reach the headset page; a camera provider or a Desktop-only hand mesh does not apply there, and the tab's status pill says so.

A preset that was deleted is refused in every case. A tracker that is missing, disabled or not yet chosen is left out of a
Run the same way, with the reason in its log, and refused by Publish, Build and Export: Publish leaves out only a tracker that
is there but has no browser side.

The source picker remains fixed to the running acquisition source; stop the app before choosing another provider. Hands does not
open a second capture session while driving it. Grid, monitor resolution, axes, object and orbit controls remain preview-scene
controls rather than adding content to the app. The preview canvas stays available. Older app bundles that lack the drawing-control
contract need rebuild/relaunch. When no app runs, the existing explicit Hands session follows the editor's selected preset.
Apps opened from a panel-launched Launcher inherit that running Launcher's provider and profile, even if their
own choice differs; starting the same app directly uses its own choice.

Publications and packages embed their build-time skeleton profile and packages freeze the provider. Later edits
or deletion cannot change them; rebuild to adopt new values. An app opened from a packaged Launcher uses its own
package's embedded profile, not the Launcher's. Mesh choice/settings are stored in presets and used for managed
desktop runs and frozen hosted offline packages: browser previews and web publication remain skeleton-only.
Package output contains only declared distribution-approved mesh files and package-relative launch paths, never author-home receipts or live credentials. Mesh plugins declare their packageable CPU values; other execution settings disable only Build with CPU/other-preset guidance, without changing the existing preset status pill, Run or Publish. No settings projection or optional execution generation is packaged. The complete hand closure is carried with either Embed value; actual published-content mesh execution still needs the separately planned host/gateway admission work.

## Device-backed acceptance

The runtime and browser contract tests use inert providers and fixture geometry; they do not prove a real tracker or
processor works on a particular machine. With a real desktop app, check the locked icon's tooltip, stable tab-row layout and matching tab values, independently
hide/recheck mesh and skeleton, then change transform, appearance, mesh color, layer enable/remove/add and supported quality/device
settings. Preparation may be asynchronous, but valid mesh must return for the chosen generation without switching acquisition.
Stop and relaunch: the saved app preset must be unchanged and the temporary adjustments must be gone.

## Independent modules

Camera calibration is **not** part of Hands. Open the separate [Calibration module](calibration.md) at `/calibration/`.
Its output is a B-to-A camera-space rigid transform, bound to both cameras' serials and exact profiles, not an app-hand offset.
The [stable output contract](calibration.md#stable-output-contract-version-1) is available to future hand providers.
Existing calibration code and state remain intact. Browser landmark and two-view fusion algorithms are retained,
unwired from product pages, as source for a future provider. No such provider is implemented here.

## Recordings console (library/settings delivery)

The embedded recorder contributes **Recordings** beside Jobs, Logs and Debug, including a status-bar opener.
With no recordings, the body shows only centered **No recordings yet.**, without transport controls.
Each saved take is one line in the Builds list's style, its name, range and kinds joined by dots, with one selection.
Hovering a take shows its **Rename** and **Delete** buttons on the right, as on a Builds row, without changing the row.
Rename, also in a take's context menu, opens the shared Apps editor on the same line; Enter/apply or leaving focus
commits, Escape/cancel cancels and a blank keeps the previous name. Delete asks **Delete recording?**, identifies
that take by name and offers **Cancel / Delete**. Revisions protect edits against other clients.

For a nonempty library, the drawer header holds the playback controls after the title: Play and Stop
icon buttons in the run-control style, position with non-destructive In/Out, and the time. **Play and Stop use acknowledged backend state** for a selected recording and the supported current standalone
Hands target; Play remains unavailable without that target. Selection releases old replay without auto-Play,
Stop retains position/acquisition, and Play at Out restarts In while retaining target Pause. There is no separate
player or recorded-profile application. A held position/range draft survives polling and cannot retarget another clip.
The round Record control is immediately after Pause but remains disabled grey. Core now exposes a passive,
bounded before-drop publication capability for managed native Hand runs and Hands sessions through the
[versioned plugin contract](embedded-extensions.md#raw-hand-publications-optional-server-capability-version-1),
with original data/clocks, fresh-source eligibility and explicit loss/retirement. It neither starts hardware nor takes
another acquisition lease. Capture wiring, saving and current/max feedback remain separate; this UI has no
capture commands or simulated progress.
Opening this UI never starts hardware. Ready remains visible in the fixed shared status slot; adding Record never
moves Play/Pause or recenters the pill when captions change. Record has the one-word tooltip **Record**, even disabled. Closed/restarting panel sessions pause polling quietly;
unreachable reads back off without toasts, persistent errors never repeat per poll, and shared recovery reloads the page
automatically. A failed reachable user action may still report once. **Settings → Input recorder → Max clip duration (seconds)** uses normal
revision-safe plugin config, default **120**, integer range **5–600**, step **1**; it is not part of a hand preset.

The library belongs to the server-resolved integration home's `recordings` directory, not the projects or model-runtime
home. Raw UUID JSON stays immutable; name/range metadata is separate. Reads are passive; nothing is automatically
converted, uploaded or copied into packages/source exports. See the [plugin documentation](../embedded/plugins/hand-recorder/README.md)
for format, safety bounds and the separate capture/playback delivery boundaries. Existing retained readers/files below are unchanged.

## Retained recording integration (not reachable from Hands)

Hands no longer mounts Record, legacy recording tools or any recording placeholders. Recorder implementations,
compatibility readers and API routes remain intact; stored recordings are not deleted or migrated. Their future UI
placement is deferred. The recorder integration object uses detached nodes, preserving its API for the parallel live
component without exposing recording actions or loading the legacy recording tool module.

The page exports `handsPage` from `ui/pages/hands.js`: `view`, `snapshot`, `request`, and `recorder`.
`snapshot` is the latest incorporated revision-bound editor snapshot, not the running session's profile authority. While `view.active`
the session component owns ordered SDK profile updates; saved-file polling changes only idle preview.
`view.profile` returns a cloned validated applied profile. Start must reject `recorder.replaying` (including async
replay setup). Never derive recording provenance from unsaved controls or acknowledge a profile merely reaching disk.

The live-session component calls `handsPage.recorder.connect({ producer, format })`:

- `producer.recordingSource()` returns the selected source/session/epoch and validated portable profile snapshot, or null when idle.
- `producer.subscribeRawFrames(listener)` returns an unsubscribe function; events contain owned raw native packets, source sequence and capture/publication times, before SDK adjustments/filtering.
- `producer.subscribeLifecycle(listener)` retires/finalizes the current recording on Stop/failure/epoch change.
- `format.validate(document)` validates the agreed raw format and every native packet. `format.replay(document, { view })` explicitly plays it through a fresh view epoch and returns a disposer.

The agreed format is `kind: xrbuild-hand-session`, version 1, raw `panel-metres`,
`processing: provider-published`, `globalAdjustmentsApplied: false`, axes `x-right,y-up,z-viewer`,
clock `windows-qpc-ms`, source/session/epoch provenance and a frozen portable `profile`.
`samples` contain original sequence/capture/publication times and base64 unchanged native HANDS v2 packets.
Caps are 16 MiB encoded, 10,000 samples and 120 seconds; gaps stay gaps. Recording stops visibly on a cap or session retirement.
New captures remain in memory with explicit Export (`.xrbhands`). Navigation warnings persist after download
initiation, which cannot prove durability; replacing that buffer requires confirmation. Imported files already exist on disk.
No control claims to record before the compatible producer/validator arrives in the live-session change.

Replay uses the recorded profile once, not the current live profile plus the recorded profile.
The replay view wraps `setProfile` and `beginSession` with `mode: replay`; current-profile polling leaves that snapshot alone.
Stopping replay restores the current saved profile. Live and replay cannot concurrently feed the view.
Legacy CSV/RGB/RGB-D/paired files use their unchanged readers and original spaces, not the provider-stream schema.

The optional `hands-recordings` export is a contained checked component, not a second page.
Its exact asset allowlist serves only legacy reader helpers through `/hands/tools/`; bounded same-origin
storage operations use `/api/hands/tools/`. No device/model/inference/fusion module is started by loading it.

## Current-processing recorded input

A running standalone Hands page can acknowledge the core recorded-input protocol. Only that live page/session/
epoch becomes a hands-kind target; idle pages, other owners, legacy replay and managed app documents do not.
Adoption retains the existing worker, acquisition lease, socket, clock exchange, profile/correction, mesh runtime
and view. It switches only viewport ingress to the published `RecordedHandSource`. The current pipeline and
geometry are applied once; no captured settings or legacy `mode: replay` are loaded. Optional mesh failure is
still skeleton fallback, not input-consumption failure.

Controls and ordered ACKs use the authenticated session channel independently of RAF. Muted native packets
are validated/drained/ACKed in a bounded slot for source health, never viewport/capture/interaction/mesh evidence.
The replay input clock is bounded by the core ACK frontier; CPU/transport/control deadlines stay wall based.
Discontinuities reset hand/target contact barriers. A visible later neutral/exit/front-side capture must re-arm;
preview, repeated drawing and hidden warm-up cannot activate a test target.

Drawer Stop releases replay, not acquisition. Return to live discards pending input and requires both a later
source sequence and mapped capture strictly after release (after Resume when target Pause is retained), with
the existing 250-ms freshness/uncertainty/future checks. Missing input stays Waiting/Stalled. Actual Hands Stop,
owner loss, heartbeat expiry and worker death retire both the target and acquisition through existing teardown.
Synthetic adapter/session tests are not physical driver/gesture/mesh acceptance.

## Data

Default's source, adjustments, correction and mesh selection/settings stay in workspace `config/hands/profile.json`, unchanged
by introducing presets. Named presets and the shared editor selection live in `config/hands/presets.json`.
Saves are bounded, validated, revision-checked atomic replacements. On Windows, if a reader briefly holds either file
open, the panel retries replacement after checking that the saved revision is still current. If replacement remains
blocked, the last saved file stays in place. A malformed preset store is reported, never automatically reset;
Default remains usable. Provider calibration is never copied into a preset.
The existing right-side component owns both standard direct-panel groups, independent immediate resets, committed-edit saves and revision/delivery handling;
see [adjustment behaviour](hand-adjustments.md).
Legacy pose CSV remains in `.xrb/hand-tracking/recordings/`; optional calibration/preferences remain in
`config/plugins/input-hands/preferences.json`. Exports and models stay in their existing locations.
The page redesign does not migrate, delete or rewrite user data. Replay preserves a recording's coordinate space
and provenance; old camera-relative data is not silently promoted to provider input or adjusted twice.
