# Proposal

## Why

Cable status steadiness, Asleep, Play that waits for and wakes a Wi-Fi Quest, and the Disconnected refresh were each checked only against stand-ins. A Quest has been seen flipping between Disconnected and Connected, and staying Disconnected on Cable until its USB cable was replugged. One Debug test on a real Quest should record what the panel, adb and Windows saw at each moment so those behaviors can be confirmed or a miss can be placed.

## What Changes

- Add a Debug-only check, Quest connection by cable and Wi-Fi, with three independent steps: Cable (idle, sleep, wake, Play and unplug), Wi-Fi (Play on a sleeping, unplugged Quest) and Recovery (Cable after Wi-Fi with the cable left in, then the Disconnected press).
- Every step reads the Run badge's status, the adb device list and the Quest's power every 3 s into one log, with serials and addresses replaced by labels, and adds read-only snapshots of the adb version and server, the Run phase and the Windows device list.
- A Cable miss in Recovery is placed as a panel, adb and driver, or below-adb cause before the press, and the result lines answer whether the Quest stayed Connected, showed Asleep only while asleep, had Play blocked only after an unplug, opened the app over Wi-Fi and came back without a replug.
- The console script keeps every check it offers today and does not offer a Debug-only check.

## Capabilities

### Modified Capabilities

- `pc-checks`: the Quest connection check, and Debug-only checks that the console script does not offer.

## Impact

`tools/pc-checks` (engine, parts, console script and the new connection runner and readings), the Debug Tests report readings in the control panel and `docs/pc-checks.md`. No panel behavior or headset connection code changes.
