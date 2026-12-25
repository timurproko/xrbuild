# Proposal

## Why

Headset Run was refused, so trying an app on a Quest meant building and publishing it each time. A Quest on a USB cable (or ADB over Wi-Fi) can open the app straight from the panel, and a Dev server can show edits live there as on Desktop.

## What Changes

- Headset setup gets a pinned Android platform-tools step with its license; the panel never looks for a global adb.
- The Run tab shows the Quest the panel finds, a Cable / Wi-Fi switch and Dev server for Headset; Run is off, with the reason, until a Quest is ready.
- Run serves the last build, or the app's dev server, to Quest Browser over `adb reverse`, opens it in XR with the Headset Run values and controller bindings, and Stop closes it.
- A `headset` PC check runs the cable, asks for the unplug and runs Wi-Fi in one log.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: Headset Run on a connected Quest.
- `pc-checks`: the headset check.

## Impact

The Headset plugin's setup, the panel's run admission, preview route and Run tab, and `tools/pc-checks`. Packages and the runtime are unchanged. Existing Headset users install platform-tools once in Headset setup before Build reads Ready.
