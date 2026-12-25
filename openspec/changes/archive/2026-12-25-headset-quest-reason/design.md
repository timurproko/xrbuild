## Context

Headset Run reads `adb devices -l` through the adb that Headset setup recorded in the plugin's `installed.json`. The Run tab polls the panel's device route every 3 s and shows the Quest's name or "No Quest connected"; the reason why no Quest was found only reached the Run button's and the status's tooltips.

## Decisions

- **The status carries a `problem` flag.** It marks a reason that must be fixed before any Quest can be found or used: no adb, adb failing, USB debugging not allowed, several Quests. The Run tab draws such a reason in the shared `.warning` alert under the Platform row. "Plug in the Quest" and "switch Wi-Fi on first" are ordinary waiting states and stay in the tooltip, so a person without a Quest at hand sees no warning.
- **A failed read of the device route shows no warning.** The route fails while the panel restarts, and that must not flash a warning.
- **Headset setup's Android SDK adb counts.** `installed.json` records the SDK path when the Android SDK step ran; its `platform-tools/adb(.exe)` is the same Google release family, installed and pinned by the same setup. The platform-tools step's adb wins when both exist. No path search, environment variable or other tool's adb (such as Meta Quest Developer Hub's) is read, so the provisioned-tools rule holds.
- **A missing adb is offered as a Run tab prerequisite.** When the adb read finds no tools, the panel asks the headset packager for its platform-tools step and attaches its label, size detail and license link as `setup` while the step is missing and installable. The Run tab draws it with the publisher prerequisite pattern (Install, the warn-toned Prerequisite chip, the reason as a help line), the shared license question and the shared setup progress dialog. A new route starts the same step as a `packager-setup` job; it refuses without the accepted license and once the step is installed, and drops the cached Quest read when the job ends.
- **Unauthorized devices are kept.** adb lists product, model and device only for an authorized device, so the Quest filter keeps any device that is not in the `device` state; its state then gives the reason (allow USB debugging, offline).

## Risks

- A non-Quest Android device that is unauthorized or offline is treated as a Quest asking for permission. The reason it shows still names the action that unblocks it.
- A Quest left offline on a stale Wi-Fi link now shows a warning that names its offline state, where it used to read as not plugged in.
- A person can install the 8 MB step from the Run tab or the Build tab; both run the same step, and the Run tab's offer goes away once it is installed.
- The Run tab's status label may be restyled separately; the warning is a separate element under the row, so it does not depend on that label.
