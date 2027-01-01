# Proposal

## Why

A headset that stays plugged in can still read Disconnected on Cable, and the refresh press then only says the headset was not detected. Only a replug brought it back, and nothing recorded whether Windows or adb had lost the headset, so the next miss could not be placed either.

## What Changes

- The Cable refresh press reads Windows' own USB list for the headset beside adb's inventory and places a miss: adb lost it, its debugging interface is missing, it is absent or it has a USB error.
- When no Run, job or diagnostic test uses adb, the press restarts the host adb server for a headset Windows still lists with its debugging interface, and asks a headset it reaches over Wi-Fi to restart debugging in USB mode when Windows lost it.
- Each outcome that still needs a person says so in one short line, and every press writes its reading, without serials, to the panel log.

## Capabilities

### Modified Capabilities

- `platform-targets`: Cable connection refresh places a miss and recovers it without a replug where software can.

## Impact

Control-panel Cable refresh, the Run row notice, the headset adb stand-in and the Cable refresh tests.
