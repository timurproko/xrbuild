# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Hands is not offered in the Apps Input dropdown on a platform where it cannot run.
- A stepped UI Kit slider shows its step names and a dialog shows a left-filled bar or a spinner.
- Delete project, Cancel and Save act once and never leave Display or Input saved empty.
- Rebuild leaves an app running current code and restarts the panel itself when needed.
- The status bar shows Restart, Rebuild or Update only when needed, disabled with a reason when blocked.
- The console drawer opens on any page, filters by chips and lets the page scroll content out from under it.
- Each page ends one padding above the status bar with scrollbars and fades inside its content area.
- Settings no longer shows the Headset toolchain fields while Headset setup still enables Headset builds.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-ui-kit-step-names-and-loading",
  "sourcePr": 108,
  "archive": "openspec/changes/archive/2026-12-02-add-ui-kit-step-names-and-loading/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-02-add-ui-kit-step-names-and-loading/acceptance.md",
  "finalizedDate": "2026-12-02",
  "specBaseSha": "57755f33f2370821f65938d1714bc0c7f890cb22",
  "acceptanceScenarios": [
    "Hands is not offered in the Apps Input dropdown on a platform where it cannot run.",
    "A stepped UI Kit slider shows its step names and a dialog shows a left-filled bar or a spinner.",
    "Delete project, Cancel and Save act once and never leave Display or Input saved empty.",
    "Rebuild leaves an app running current code and restarts the panel itself when needed.",
    "The status bar shows Restart, Rebuild or Update only when needed, disabled with a reason when blocked.",
    "The console drawer opens on any page, filters by chips and lets the page scroll content out from under it.",
    "Each page ends one padding above the status bar with scrollbars and fades inside its content area.",
    "Settings no longer shows the Headset toolchain fields while Headset setup still enables Headset builds."
  ],
  "archiveDigest": "8041ca14e3fd176a9502c5a8cf2c82efecad021b4a121a921146b3e98a41131c",
  "specDigest": "bab7ec1ae782bc3de0d9a8a76506e87daadfb9da86b802d36e88ef5fbe86dd42",
  "tasksDigest": "3e09fd5553cf16ad83c38b572a261c68ee648fae7ef361071c9aa94c4518014b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
