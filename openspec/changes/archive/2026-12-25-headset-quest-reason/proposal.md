# Proposal

## Why

A Quest that Meta Quest Developer Hub showed as connected read only "No Quest connected" on the Run tab. XR Build looks for a Quest only with the adb Headset setup installed; with none installed, the reason sat in a hover tooltip. Headset setup's own Android SDK adb did not count, and a Quest still asking to allow USB debugging was reported as not plugged in. On a fresh PC the missing adb also sent the person to the Build tab before a Quest could run, without saying that it is a prerequisite of Headset Run.

## What Changes

- A yellow warning under the Run tab's Platform row names what blocks finding a Quest: adb failing, USB debugging not yet allowed on the Quest, or several Quests. A Quest that is simply not plugged in shows no warning.
- While Headset setup has installed no adb and its platform-tools step can install on this PC, the Run tab shows that step under the Platform row as a prerequisite, laid out like a publisher's: **Install**, a **Prerequisite** chip and the reason. **Install** asks for the Android SDK license, then runs Headset setup's own platform-tools step in the shared setup progress dialog; the Quest shows once it is installed. Where the step cannot install, the warning names where to install it.
- The panel also uses the adb in the Android SDK that Headset setup installed when its platform-tools step has not run. It still never uses an adb from the PC's path or from another tool.
- A Quest that lists as unauthorized (adb learns no model for it until USB debugging is allowed) is reported as asking to allow USB debugging.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: Headset Run's status shows a blocking reason in the open and offers a missing adb as a Run tab prerequisite; the panel's adb may be Headset setup's Android SDK adb.

## Impact

The panel's headset adb module and its device route answer (new `problem` and `setup` fields), one new panel route that starts Headset setup's platform-tools step, the Run tab's platform row, two style rules, the stand-in adb fixture and the headset tests. The download, its pin, checksum and install folder are Headset setup's, unchanged; no new path lookup.
