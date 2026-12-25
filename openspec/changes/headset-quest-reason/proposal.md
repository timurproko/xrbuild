# Proposal

## Why

A Quest that Meta Quest Developer Hub showed as connected read only "No Quest connected" on the Run tab. XR Build looks for a Quest only with the adb Headset setup installed; with none installed, the reason sat in a hover tooltip. Headset setup's own Android SDK adb did not count, and a Quest still asking to allow USB debugging was reported as not plugged in.

## What Changes

- A yellow warning under the Run tab's Platform row names what blocks finding a Quest: no adb installed (with where to install it), adb failing, USB debugging not yet allowed on the Quest, or several Quests. A Quest that is simply not plugged in shows no warning.
- The panel also uses the adb in the Android SDK that Headset setup installed when its platform-tools step has not run. It still never uses an adb from the PC's path or from another tool.
- A Quest that lists as unauthorized (adb learns no model for it until USB debugging is allowed) is reported as asking to allow USB debugging.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: Headset Run's status shows a blocking reason in the open; the panel's adb may be Headset setup's Android SDK adb.

## Impact

The panel's headset adb module and its device route answer (a new `problem` flag), the Run tab's platform row, one style rule, the stand-in adb fixture and the headset tests. No new download, install step or path lookup.
