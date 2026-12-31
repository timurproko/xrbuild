# PC checks

Open **Debug** and select **Tests** at the right of the header. Search **Cases** at the left by check name, command ID, platform or part. In **Run**, the platform follows the selected test: a test that runs on one platform selects it and locks the choice, and a cross-platform test offers only its platforms. Then choose the app (initially the selection from Apps), shown with its icon. Changing it here does not change Apps. For Installed Windows package, select the local `.exe` instead. Review **Prerequisites**: anything you must do or have before Start shows as a warning, and Start stays unavailable until it is resolved. A headset test's Quest row shows the headset's connection as Apps does; while it reads Disconnected over the cable, pressing it refreshes the USB connection.

Select **All steps** for an automatic comparison, or any named step to run just that part. Press the header **Start** button; while a test runs it becomes **Stop**, with no Pause, and the capture buttons stay beside it. Preparation runs first; for example, the offline package step still builds, installs and verifies its own package, but does not run the ten-minute step. Follow the instruction in the dialog. It dims the page below the header, which stays usable, so **Stop** and the capture buttons work while the rest of the page takes no clicks. Drag the dialog by its darker header band or the six-dot handle at its top center, or focus the handle and use the arrow keys, to a comfortable place; it stays there as steps change. While a headset test waits for the app, the dialog names the stage from the panel's own run state: preparing the app copy, starting the Dev server, waking the headset and opening the app, the app open but not yet drawing (put on the headset), the switch from XR Build Dev to Meta Browser with its reason, and the prompt to press Enter in Meta Browser, shown again after a reload. When a launch ends, the recovery question gives the panel's own reason. After an answer the dialog says so instead of repeating the question. **Next** (beside **Stop test**) ends a wait or measurement the headset test is in: answer that step's questions as usual, and the step's answers are saved and the run goes on to the next step, or finishes after the last one. The report marks the step as moved on by the person, names the readings it lacks, and records the run as incomplete, never as a measured pass. Every headset test has it wherever a step waits or measures: Hands and Controllers, Hand appearance, Render variants, Mode, App launch, Headset, Wake, Embedded Headset package (the ten-minute wait), Pointer and Input and Quest connection. Where a part cannot be cut short safely, such as building the test package or restoring the Quest's Wi-Fi and removing the test app, the dialog says it is finishing that first and Next waits until it is done. Each headset start also logs how long its stages took (preparing the copy, starting the Dev server, opening the app, the first drawn frame), read every half second. Use an answer button or **Other** for a short observation. **Stop** ends the run; refreshing the tab reconnects. A page load is not an immersive frame, and a frame is not proof of what the wearer saw.

The header reads **Ready** whenever no test runs; the outcome is in **Results**. Each run there shows its outcome as a coloured edge and a word: done, failed, interrupted, stopped or incomplete. Open **report** on a run to see where it ended and why, each step with its result and your answers, the report text and the files actually saved. The copy action beside a file copies its reference; the report box copies all text. The folder reveals that file. Point at a run, or tab to it, to show its delete button; deleting asks first and removes the run's report and local files together, and a running test cannot be deleted. The tab strip's **Actions** menu offers **Copy local path** and **Open Logs**. Logs contains events, not files. Keep raw host logs, camera data and hand timelines on the PC. Debug retains at most 100 finalized runs for 30 days; expiring a run removes its report and private capture folder together. Console output is not part of this archive.

## Console automation

`tools\pc-checks\pc-checks.cmd` uses the same runner. The following instructions and output names apply to the CLI, which writes local logs beside the script (or to `--out`).

1. Update XR Build (**Update** in the panel menu) so the script is current. For a panel check, run the app once or
   leave it running: the script runs the app XR Build is running or ran last. For an installed package, use the
   separate steps below.
2. In the XR Build folder, open `tools\pc-checks` and double-click `pc-checks.cmd`.
3. Type the check's number, and any options you were given, then press Enter. For example `2`, or `1 --app Launcher`.
4. Sit in front of the display and follow the window. It names each step and says when to move your hand.
5. When it says **Finished**, Explorer opens with the log selected. Keep the file and any hand-timeline export local; raw output can contain private paths and motion data.

If something stops the check, the window ends with why it stopped and where the log is, and waits for Enter before it
opens Explorer with the log selected. The local log keeps everything up to the stop.

| No. | Check | What it does | Takes | Writes beside the script |
|---|---|---|---|---|
| 1 | `hands` | Runs the app for 60 s while you move a hand; records page and hand rates every second and the app's logs | 2 min | `pc-check-hands-<time>.txt` |
| 2 | `delay` | Runs the app with the 60-second hand timeline ([Debug](debug.md)) and summarises each step from camera to display, and how evenly the drawn hand steps while you move it | 2 min | the log and `…-hand-timeline.json` |
| 3 | `sync` | **Sync render with tracking** on for 60 s, then off for 40 s, with the hand timeline during the first part | 3 min | the log and `…-hand-timeline.json` |
| 4 | `record` | Closes the app and records the cameras for 20 s with the workspace's `pnpm bench:hands record`, while you hold a hand still, then move it slowly, then fast | 2 min | the log and a `…-recording` folder |
| 5 | `eyewidth` | Runs the app at **Eye width** Full for 40 s, then Panel for 40 s, while you move a hand, and records page and hand rates and how wide each eye is drawn. It then keeps Panel on screen and asks what you see at thin edges, small text and the hand: press Enter alone to switch between Panel and Full, then type your answer | 3 min | `pc-check-eyewidth-<time>.txt` |
| 6 | `turn` | Records the cameras for 20 s like `record`, then replays the recording with the workspace's `pnpm bench:hands turn`: on TensorRT, then CUDA, each with the hand tracker's turn wait off, then on, and **Sync render with tracking** on at Render 45, Tracking 60 and Rate step 10. The log holds the comparison table, each run's rates and turn wait totals, and whether the wait helps on each engine | 12 min | the log and a `…-recording` folder |
| 7 | `tune` | Records the cameras for 20 s like `record`, then replays the recording unattended with the workspace's `pnpm bench:hands`: `turn` (turn wait off and on), `fresh` (fresher frames off and on) and `sweep --latency-variants` (second-hand search every 10th pass, a wider depth sample and lighter smoothing against the shipped settings), each on TensorRT and CUDA. The log ends with one line per setting (turnWait, freshFrames, second-hand search interval, depth sample, smoothing) saying keep or change with the numbers behind it, hand drops included, and whether the hand models ran on TensorRT | 90 min | the log and a `…-recording` folder |
| 8 | `scene` | Runs Ascendis (or the app you name) at its **Scene detail** App setting High, then Medium, then Low for 40 s each while you move a hand, restarting the app for each level. For each level the log gives page fps, hand tracking fps, hand delay from camera to display (as `delay` measures it), GPU load and the page's frame time, then how much Medium and Low sped hands up against High | 6 min | `pc-check-scene-<time>.txt` |
| 9 | `cameraview` | Runs the app with the camera view off for 60 s, then restarts it with the camera view on for 60 s, while you move a hand. For each it gives page fps, hand tracking fps and each camera's frames a second, then whether tracking fps with the view on stays within 5% of off and each camera gives about 60 frames a second in both | 4 min | `pc-check-cameraview-<time>.txt` |
| 10 | `present` | Runs the app twice with **Sync render with tracking** off, each time for 60 s with the hand timeline while you move a hand: first with the host's present option off, then on. Prints the present call, present to sync, draw to paint, sample to sync, page fps, tracking fps and the share of presents made while an earlier picture was still unshown (queued ahead) and the count of display refreshes that repeated a picture for both, then a verdict | 4 min | the log and two `…-hand-timeline.json` files (`-off-`, `-on-`) |
| 11 | `headset` | Copies the selected Vite app, starts it through Headset Run with **Dev server**, and checks a source edit and fresh immersive draw over USB. It starts Wi-Fi while USB is available, then asks you to unplug USB and verifies a full reload over Wi-Fi. Wear the headset before starting. If the check asks, press **Enter** on the app page in **Meta Browser**, again after a full reload. Optional **XR Build Dev** attempts automatic entry and can fall back to Meta Browser. Check that the app draws and Stop leaves XR. The log identifies the path that drew on each launch and reload; the check removes its copy and never edits the selected app. Set up Android platform-tools, Developer Mode and USB debugging first; the development launcher is not required. | 5 min | `pc-check-headset-<time>.txt` |
| 12 | `shake` | Runs the app five times for 60 s each with the hand timeline while you move a hand, changing no saved setting: with no correction layer and **Sync render with tracking** off, with no layer and Sync on at Render 45, Tracking 60 and Rate step 10, and with the Smoothing layer alone at Prediction 0%, 50% and 100% with Sync off. One table gives every variant in a column: the hand tracker's wrist jitter by speed (bins 0 to 0.05, 0.05 to 0.15, 0.15 to 0.3, 0.3 to 0.5, 0.5 to 0.8 and over 0.8 m/s), the drawn wrist's jitter moving and still, wrist steps, lag, how old the pose a draw used was at the sample and at the display target, refreshes that repeated a picture, page and tracking fps, the tracker's pass times and hands lost. It prints no verdict: the log informs the Sync render default and Smoothing's default Prediction | 8 min | the log and five `…-hand-timeline.json` files (`-no-layer-`, `-sync-on-`, `-smoothing-0-`, `-smoothing-50-`, `-smoothing-100-`) |
| 13 | `handpresets` | Runs the app twice for 40 s each, with the first two Hands presets, restarting it for each while you move a hand. It switches the app to Desktop for the run and puts the saved Hands preset and platform back afterwards. Prints page fps, hand tracking fps and the hand-to-display timing for each preset, and the second against the first. It stops before starting when fewer than two Hands presets exist. | 3 min | the log |
| 14 | `render` | Starts a disposable copy of the app on the Quest over the cable for Anti-aliasing Auto, On and Off, Render scale 150%, and the Foveation comparison: startup at 0, live changes to 1 and back to 0, then a fresh startup at 1. Its last step starts at the defaults and, while the same copy runs, changes Anti-aliasing to Off, Render scale to 150%, Anti-aliasing to On and Render scale back to 100%. After an XR frame it logs the WebGL context's anti-aliasing, the active layer's kind and size, the scale and multisampling the layer was made with, and the layer's actual `fixedFoveation`; for the last step it says how many changes gave the session a new layer and whether Foveation stayed. It marks missing, unsupported and mismatched readings rather than treating saved settings as proof. Wear the headset and compare the edges during the comparison; a matching readback confirms the layer value, not a visible difference. | 10 min | `pc-check-render-<time>.txt` |
| 15 | `wake` | Runs the headset check's disposable Dev server copy over the cable. Before Play it asks you to take the headset off until its screen is dark (unattended: waits 2 minutes). Play must wake the headset by itself. The check credits Play with a wake only from one attempt in the run log written before its own Stop: the first power reading at Play read as asleep, an acknowledged put-on (a command reply, not proof it woke), an awake reading, one launch, an admitted page and the proximity sensor's hand-back, in that order. An unacknowledged put-on, a hand-back before the page or only after the check's Stop, or a page a retry or fallback opened leaves the attempt not qualified, with the reason. Page admission, whether Enter had to be pressed by hand, and a confirmed immersive draw are separate result lines. Once the panel confirms a draw it asks you to take the headset off again for about 4 minutes with the app open, then asks whether the app still draws. The survival line gives that timed wait, the run's phase and whether the page still renewed its frame lease, never that the headset slept again, and keeps your answer apart, also when the run ends afterwards; it says not measured only when the run ended during the wait or the check stopped before it. The log gives the run's panel lines. It runs over the cable only; Play waiting for and waking a Quest over Wi-Fi is covered by the Quest connection check below | 15 min | `pc-check-wake-<time>.txt` |
| 16 | `headset-package` | Builds an embedded UI Kit copy, installs it on the USB-connected Quest and opens it from the launcher. It records Meta's WebXR activity, fetches the page after ten minutes, then reopens with Wi-Fi off and restores the original Wi-Fi state. It asks whether each launch was immersive with hands. It removes its temporary project and installed test app; the package and signing identity remain in the workspace. Headset Build Setup and USB debugging must already be ready. | 15 min | `pc-check-headset-package-<time>.txt` |
| 17 | `mode` | Starts a disposable copy on the Quest over the cable in each saved Output. Each Run switches to the other Output and back without restarting, holding each appearance for the check's seconds. One log records the lane, drawn Output and switch confirmations and times; unsupported or fallback sessions report live switching as not tested. Run once with XR Build Dev installed and once with it removed (Remove under Headset in the panel), and look for the room in MR and the app's background in VR. |
| 18 | `inputs` | Starts a disposable copy of the app on the Quest over the cable three times, each by itself: Hands only, Controllers only, Both. Each is held for the check's seconds (default 40) while you raise your hands, pick up and put down the controllers and touch a button. For each it logs the distinct readings the page's session reported, in order, as hands drawn : active controllers : controllers only tracked, and says whether they match the ticks (a hand drawn with Hands off, or a controller read with Controllers off, is marked WRONG). For Both it says whether a hand and a controller were seen at the same time and whether a controller was tracked but not active; "not seen" means this headset or browser only switches between them, or you did not hold both. The readings come from the page's own report of the run, so it covers the lane the Quest has: run it once with XR Build Dev installed and once with it removed. | 6 min | the log |
| 19 | `installed-package` | Starts the installed Windows package without the panel, waits for hand frames, then asks you to move a hand. Records the executable identity, tracker status and the fresh packaged `host.log` without resetting the cache | Up to 7 min at default settings | `pc-check-installed-package-<time>.txt` |
| 20 | `handlook` | Starts a disposable copy of the app on the Quest over the cable in VR, then MR, with Hands as its only input. It uses the Hands preset the app's Headset Hands tab shows (the app's choice, else the first listed preset, else the default hand) and logs that preset's name; nothing has to be created first. Before each mode it asks you to look at the Quest's own hands in the system menu, then records how the app's fingers and wrist edge look next to them and whether a touch with each hand responds. | 6 min | the log |
| 21 | `launch` | Opens and relaunches an app on the chosen platform. A standalone relaunch prepares its own first launch. | 2 min | the log |

The `wake` check needs the same set-up as `headset`. Play reads the headset's power over adb and only reads it; a sleeping headset is sent Meta's simulated put-on (`am broadcast -a com.oculus.vrpowermanager.prox_close`), read about once a second, and the app opens once when it is awake. The sensor is handed back (`automation_disable`) once the app's page has loaded, at Stop, after a failed start, 60 s after a launch that never loads a page, and, when the headset could not be reached, at the next headset connect or panel start; the panel keeps one `headset-wake-<fingerprint>.json` per Quest in its data folder until then, under that Quest's lock. Which power reading means awake on a real Quest is confirmed with this check: Play counts only Meta's RUNNING, or Android's Awake when no Meta state shows, as awake.

### Quest connection

**Quest connection by cable and Wi-Fi** runs from **Debug → Test** only; `pc-checks.cmd` does not offer it. It needs the `headset` check's set-up, the USB cable and the Quest on the same Wi-Fi as the PC, and takes about 15 minutes. Its three steps run in any order and write one log:

- **Cable** reads the Run badge's status, the adb device list and the Quest's power every 3 s while the Quest sits plugged in and idle, falls asleep, wakes, runs the app by Play over the cable and is unplugged and plugged back in. It presses Play once more after the unplug, which should be refused.
- **Wi-Fi** starts Play over Wi-Fi on an unplugged Quest whose screen is dark and records whether Play waited for it, woke it and opened the app, then asks the wearer whether the app draws. If Play is still waiting after a minute, it asks for one press of the power button and logs whether the Quest answered only after it.
- **Recovery** keeps the cable in, takes a baseline, runs the app over Wi-Fi, then reads Cable again. It records whether that Play turned on ADB over Wi-Fi through the cable, the step that can leave Cable Disconnected; when it found ADB over Wi-Fi already on, it offers one repeat after a headset restart. On a miss it places the cause before anything changes: a usable USB row in adb that the panel does not show is the panel's; a Quest that Windows shows but adb lists as absent or offline is on the adb and driver path; a Windows device list without the Quest's ADB interface is below adb. It then presses Disconnected, as the badge's refresh does, and records whether Cable came back, whether Play then reaches the Quest and what Wi-Fi reads. It asks for a replug only when that did not bring Cable back.

Every read is a log line with its time, leg, badge, adb rows and power state. Snapshots add the adb version and server process, the Run phase and the Windows device list for the Quest. Serials and addresses are replaced by labels such as `USB 1`. The check only reads: it never restarts the adb server, reconnects a device itself beyond the badge's own press, or changes a Windows device. The results end with whether a plugged-in Quest stayed Connected, showed Asleep only while asleep, had Play blocked only after the unplug, opened the app over Wi-Fi and came back to Cable without a replug; when the miss did not recur, they say its cause and recovery are unverified.

### Recorder photo and Hands

**Recorder photo and Hands** runs from **Debug → Test** only; `pc-checks.cmd` does not offer it. It starts the chosen app on Desktop with its saved settings, takes a photo through the Recordings library, reads it back and logs its size, layout and platform. Where the running app offers a Hands recording target, it then records Hands for 5 seconds while you move a hand, stops, reads the take back and logs its length and how many frames opened again. An app with no Hands target logs why and skips the Hands part. It takes about 3 minutes and saves one log.

### Live Pointer and Input

**Live Pointer and Input** runs from **Debug → Test** only; `pc-checks.cmd` does not offer it, because it needs a wearer's answers. It needs the `headset` check's set-up and takes about 10 minutes. It starts a disposable Dev server copy on the Quest over the cable once for each step, saving its starting Input and Pointer choices in the copy only. **Realistic models** (Controllers only, Controller on) asks whether the models are in your hands and their trigger and buttons move, then whether the dot is round and drawn on top of the panel when you point from waist, chest and eye height. **Live Pointer** (Hands and Controllers, Controller on, both inputs in each Mode) turns the Controller switch off and on, sets Ray pointer's Mode to Hands, Controllers, both and None, Dot's Mode to Controllers, Hands, both and None, the ray Colour to red, the dot Style to Ring, its Scale to 3 and its Colour to yellow while the app runs, the way the panel's Pointer tab changes a running app, and asks after each whether it changed within about a second. With only Controllers drawing a ray it asks whether a hand's dot presses a button when you pinch, and with only Hands drawing a dot whether a controller's ray shows without one. Once with your hands' rays and once with the controllers' rays it asks you to point at a button, lean back about 30 cm and say whether the dot is on the tip of the ray. After Stop it reads back that the saved Input and Pointer choices are those it launched with and that the run's temporary settings are gone. **Live Input** starts Controllers only with Controller on and no hand ray, as it is by default, adds Hands, then removes and adds back Controllers while the app runs, asking what you see each time. After each answer it logs the page's hands : controllers : only-tracked counts and its controller diagnostic: the controller models the page uses, the model load state, whether the dot is on a control, its distance from the aim in mm and how far from its ray's tip it was drawn in mm. A dot drawn more than 5 mm from the tip is marked WRONG; its distance from the aim can still read 0 mm, because that comes from where the dot is placed, not where it is drawn. With the controllers put down, the reading is of a hand's ray.

### Run an installed Windows package

1. Install the package you were given. Close any running package and stop any app running through the panel so the
   installed host can use the display and cameras. Do not clear the app data or the hand engine cache.
2. In **Debug → Tests**, choose **Installed Windows package** on Desktop. In Prerequisites choose the installed `.exe` beside `app.json`, not an installer, shortcut or development host. Press Play.
3. When prompted, move your hand in front of the cameras. The check waits up to six minutes for hand frames before a 60-second capture. Inspect the outcome and copy its report reference in Results; keep the raw log on this PC.

From Command Prompt, the same check is `pc-checks.cmd installed-package --exe "C:\Installed Apps\SampleStation\SampleStation.exe"`.
The script does not use a panel or replace the package's data folder. A new unassigned package uses
`%LOCALAPPDATA%\Apps\SampleStation\logs\host.log`; one assigned a domain uses
`%LOCALAPPDATA%\..\LocalLow\<domain>\SampleStation\logs\host.log`. The check resolves the Windows known folder named by
the frozen package contract. Older packages retain their `dataFolder` layout; a package without that setting uses
`%LOCALAPPDATA%\SampleStation\logs\host.log`. The app uses the hand engine cache in its selected root as on a normal
launch. From a development panel (`pnpm panel:dev`), the check gives the package the user profile the panel was started
with instead of the panel's sandbox home, so its data, logs and engine cache stay in these folders and outlive the
snapshot. If the check cannot match the log to this launch, it reports why and keeps any diagnostics from the child, not an
earlier `host.log` or `host.log.prev`.

The `shake` check sets the layers and Sync render's values for one run each: Sync render through the launch, its values and the skeleton layers through the settings the panel keeps for the running app, which the panel drops when the run ends and never saves. Smoothing runs alone at the Prediction named, its other settings at their defaults, and every other layer is off. A readings column reads the 50 s after the first 10 s of its run. Jitter is the root mean square distance of a wrist from the quadratic through the 7 around it, in mm, by the speed of that quadratic. Pose age is the sample's or the display target's time minus the capture time of the newest pose the page had admitted of the drawn hand. Hands lost counts as the page's Hand drops reading does ([Debug](debug.md#hand-to-display-and-hand-drops)): a hand missing from tracker results that kept arriving, back within 400 ms, is a drop; back after more, a lost hand.

For panel checks, the script leaves saved settings as it found them. It closes any app XR Build is running, starts the app with its saved
Run settings for Desktop, and switches **Sync render with tracking**, **Eye width**, **Scene detail**, the camera view
and, for `present`, the host's present option for that run only. An app whose Run platform is Headset or Browser runs on
Desktop: the script sets its Run platform to Desktop, as choosing Desktop under **Run** does, and sets the platform back
when the check ends, also when it stops or you press Ctrl+C or close the window. A platform you choose in the panel
during the check stays as you chose it. `eyewidth` needs an app of your own: an app XR Build ships cannot change its Render settings. `scene` needs an app with
a Scene detail App setting, such as Ascendis (the default for `scene`), and an app of your own too; an app without that
setting ends the check with a message saying so. Its GPU load is the busiest GPU engine as Windows counts it (the figure
of Debug's Machine card), read once a second; it shows as not available where Windows does not give it. The page reports
its frame time but not its GPU time per frame, so the log gives the frame time. The
camera recording holds camera images, about 1 GB per camera for 20 s; it stays on the PC, and only its log is sent.
`record`, `turn` and `tune` record with the hand tracker's `input-tracker-bench.exe`, which **Rebuild** puts in the
workspace's `plugins\input-tracker\bin` (or the file `XRB_TRACKER_BENCH_EXE` names). Without it they stop before
recording and say to use **Update**, then **Rebuild**.
`turn` and `tune` replay through `bench:hands`, which starts XR Build's host itself: it needs the host and hand tracker built
and current (**Rebuild** in the panel), Ascendis built once (run it in XR Build) and a workspace whose `bench:hands` has
the commands they use (**Update**): `turn` needs `turn`; `tune` needs at least one of `turn`, `fresh` and `sweep`, and compares the rest without a command the workspace lacks, saying so in the log. The script checks these before it records and stops with the step to take. Each
replay starts once the graphics card has cooled and shows Ascendis on the display for about a minute.
`cameraview` needs an app whose hands come from the hand tracker; an app with no camera input ends the check with a
message saying so. The camera view decides whether the host streams the cameras' images, as a Cameras card in Debug
turns them on while it shows them. Close every Cameras card before the check: the log says when the host streamed
images during the view off run. Each camera's
frames a second come from the last 30 s of each run's hand timeline. Before it starts the app, the check stops and
says to press **Rebuild** when the host or the hand tracker is not built from the current source.
When no panel answers, the script opens XR Build with its Start menu shortcut, except for `headset-package`.

For check 16, open **XR Build Dev** first. The check looks for the development panel from this checkout on port 5181
or 5192 and never opens the installed app. If both answer, or your panel uses another port, type `16 --port` followed
by the port in the intended panel's address. The check logs the selected port and workspace. If Headset Setup is
missing or has no usable Android platform-tools in that workspace, it stops before copying UI Kit. Finish or repair
**Build → Headset → Setup** in the selected panel, then rerun the check. Setup in another workspace does not count.

Once the app runs, a panel hand check waits for its hand tracking to run before it records, and the window shows what the hand
tracker reports meanwhile. The first start on TensorRT after an update builds the hand models for 1.5 to 4 minutes:
the check waits up to 6 minutes and keeps the app open, since closing it would throw that build away. When hand
tracking needs setup or fails, the check stops and gives the tracker's reason. The hand timeline of `delay`, `sync`,
`scene`, `cameraview`, `present` and `shake` count their 60 seconds from the app's start, so when hand tracking ran 15 s or more after the start, the
check restarts the app once and records from the new start.

The hand timeline summary of `delay` and `sync` ends with the `wrist steps` line. It compares the wrist the page drew
in each frame with the hand tracker's own wrist at that frame's display target (each tracker pose the mean of the seven
around it), over the frames where the hand moves faster than 0.3 m/s: `uneven` is the share of frames whose step is under
half or over one and a half times the tracker's, `step error` their root mean square difference and `lag` how far the
drawn wrist trails the tracker's along the hand's path. A host built before the timeline recorded wrists gives a line
saying to use **Update**, then **Rebuild**; a run that drew no hand gives a line saying so.

Every hand timeline summary also has a `wrist jitter by speed` line above `wrist steps`: the root mean square distance of the hand tracker's wrist from the quadratic through the 7 poses around it, in mm with the number of wrists, for each speed bin of the `shake` check.

Options, typed after the number or after `pc-checks.cmd`:

| Option | Meaning |
|---|---|
| `--app <name>` | The app to run; default: the app XR Build is running, else the one it ran last, else it asks; `scene` runs Ascendis |
| `--part <id>` | Run one named part; default `all`. For example `inputs --part both`. |
| `--platform <id>` | Choose `desktop`, `browser` or `headset` for `launch`. |
| `--exe <path>` | The installed package's `.exe`, for `installed-package` only. Put quotes around paths with spaces |
| `--seconds <n>` | How long `hands` or `installed-package` (default 60), or `record`, `turn` or `tune` (default 20) records, 10 to 600 |
| `--render <fps> --tracking <hz> --step <fps>` | Sync render with tracking values for `sync`; default: the app's saved ones |
| `--port <n>` | Only the panel on this port, and never open XR Build. Other checks try `XRB_PANEL_PORT`, then 5180, 5181, 5192. Check 16 uses only `XRB_PANEL_PORT` when set; otherwise it looks for the development panel on 5181 or 5192. |
| `--out <folder>` | Write the log elsewhere; default: the script's own folder |
| `--file <export.json>` | Print the summary of a saved hand timeline export, then stop |

Logs, exports and recordings in the script's folder are ignored by Git, so they never block **Update**.

## For agents

### Retrieve a finalized GUI report

The Windows diagnostics root is `%LOCALAPPDATA%/XRBuild/diagnostics`. Only `test-runs` is the report set; `test-captures` contains private journals and captures. The index retains up to 100 finalized runs for up to 30 days. Do not copy raw files into the report set.

With the **existing authorized paired file reader**, read `test-runs/source.json` and `index.json` on the intended PC before the check. Save its source ID, run IDs and start boundary, app reference, build, platform, check and scope. After completion, resolve the copied `xrbuild-log://v1/<source>/<run>/report` exactly. For automatic pickup, use only a newly started, finalized match after that boundary. `resolveReport(read, request)` in `tools/pc-checks/reports.mjs` accepts a byte reader rooted at the already authorized `test-runs`; pass the reference, or `{source,seen,after,app,build,platform,check,scope}`. It checks the source, artifact ID, retention, manifest byte length and digest. A reference grants no access. If the computer is unavailable or access denied, leave the evidence pending. Never use another computer, an earlier run or a local-only capture instead.

- A check that compares settings (A against B, such as Eye width Full and Panel, or Sync render with tracking on and
  off) switches every variant itself during one run and writes one log covering all of them. Never ask the person to
  switch a setting by hand between runs.
- For installed-package evidence, read the executable path and SHA-256, PID, package version when present, hand status
  samples and packaged `host.log`. The executable fingerprint identifies the executable file, not its DLLs or the ZIP.
  Check the log for which models initialized and which engine ran; a finished capture is not itself a model verdict.
- A panel log starts with the computer, Node.js version, panel port, workspace and the core commit that ran. Then come
  the steps with a time each, the hand tracker's status while the check waited for it, the results (rates, pacing and
  the hand timeline summary), the per-second samples (with the tracker's status in any second hand tracking did not
  run), the panel's lines of the run and the run's `host.log`. `turn` and `tune` add the `bench:hands` report of each replay after the
  results. `cameraview` gives the pacing of each of its two runs and adds the camera view off run's `host.log`; the
  last `host.log` is the camera view on run's.
- A check that is missing belongs in `engine.mjs` and `parts.mjs`: add it to `CHECKS` (the menu, in order), `RUNNERS` and
  `STEP_COUNTS`, keep its results in the same log, add its row to the table above and ship it in its own pull request.
  A check the person runs only from Debug Tests sets `debugOnly`: it keeps its number, `pc-checks.cmd` does not offer it, and it gets its own section above instead of a row.
  Keep a check that launches an installed package on the no-panel path.
  The person updates XR Build before running it.
- To try a check where the devices are missing, run it against a local panel without the menu, the closing pause or
  Explorer: `set XRB_PC_CHECKS_UNATTENDED=1` and `pc-checks.cmd hands --app Launcher --port <port> --out <folder>`.
  Launcher has no hand input, so the check records at once and the hand rates stay at zero; an app with hand input
  waits for hand tracking as on the PC. `host.log` is read from that panel's workspace, `logs\apps\<app id>`.
