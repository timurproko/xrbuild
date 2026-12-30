# Design

The check reads the panel the way the Run row does: `GET /api/headset/device?connection=cable|wifi` every 3 s with the row's 15 s timeout, and the badge label follows the row's rule (Asleep, Connected or Disconnected). The selected connection lives in the browser, so the check selects a connection by which status it reads and records that it did not change the person's selection. A Disconnected press is the same `POST /api/headset/device/refresh` the badge sends.

A background reader tags each sample with the current leg (idle, falling asleep, asleep, waking, awake, cable play, unplugged, replugged, baseline, wifi selected, cable selected, after press). Every leg where the Quest is plugged in, asleep or not, decides whether it stayed off Disconnected; Asleep on a leg where it is worn and awake counts against Asleep only while asleep, and the asleep leg records how many reads showed Asleep. Each sample adds the adb device list from the panel's own pinned adb, because another adb version would restart the shared server, and the Quest's power words from `dumpsys power`. Serials and Wi-Fi addresses become `USB 1` and `Wi-Fi 1` labels that stay the same through the run.

Snapshots, taken at the Recovery baseline before any transport change and at a miss, add the adb version, the server process, the Run phase and `Get-PnpDevice -InstanceId 'USB\VID_2833*'`. The check never restarts the adb server, never reconnects a device beyond the badge's own press, never runs `adb usb` and never changes a Windows device.

A miss is placed before the press. A USB row adb lists as a usable device that the panel reports Disconnected is the panel's; an unauthorized row is USB debugging; Windows showing the Quest's ADB interface while adb lists it absent or offline is the adb and driver path; Windows without that interface is below adb; an unreadable Windows list leaves it unknown. After the press the check records whether Cable came back by the press or by polling soon after, whether Cable Play then reaches the Quest and what Wi-Fi reads, and asks for a replug only when Cable is still Disconnected.

Whether the Wi-Fi Play in Recovery turned on ADB over Wi-Fi through the cable comes from the panel's own timing lines in the run log. When it found ADB over Wi-Fi already on, the leg that can leave Cable Disconnected did not run, so the check offers one repeat after a headset restart and the results say so.

Play over Wi-Fi uses the engine's headset run with a waiting precheck: a remembered Quest that is not answering yet is admitted instead of refused. After a minute of waiting the check asks for one power-button press, as an instruction rather than a question, because Play may reach the Quest at any moment and ask its own Enter question.

The check is marked `debugOnly`: it keeps number 22 in the catalog, and the console script neither lists nor accepts it, so its existing menu and messages are unchanged.
