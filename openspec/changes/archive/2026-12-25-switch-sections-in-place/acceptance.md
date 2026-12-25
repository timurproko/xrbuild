# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A plain click on Apps, Plugins or Settings in the product menu shows that section with the new address, menu label and page title, and the browser makes no document request.
- Back and Forward show the section the address names.
- A Ctrl-click, Shift-click or middle-click on a section link is not taken over by the panel.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "switch-sections-in-place",
  "sourcePr": 524,
  "archive": "openspec/changes/archive/2026-12-25-switch-sections-in-place/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-switch-sections-in-place/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "292669e4ee9c638ad6aa9bb2608a9389f18bf4f2",
  "acceptanceScenarios": [
    "A plain click on Apps, Plugins or Settings in the product menu shows that section with the new address, menu label and page title, and the browser makes no document request.",
    "Back and Forward show the section the address names.",
    "A Ctrl-click, Shift-click or middle-click on a section link is not taken over by the panel."
  ],
  "archiveDigest": "fc86798a3eea53fcca046871b9a388c7c75acc807dac6fab593fab8b7ac416b5",
  "specDigest": "33a047b7671404ec251962fba5fb077d20e4afcaff26b2bc23fddb9e71f9502b",
  "tasksDigest": "dd616f56c2cd4ea53684c25213aa66acf0d9f9ed759db1c3038cf49e90ac1290",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
