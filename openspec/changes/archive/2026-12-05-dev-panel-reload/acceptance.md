# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Only a developer-mode panel watches its ui folder and sends one coalesced assets-changed event per burst of saves.
- A saved panel stylesheet applies without a page reload, and a partly filled field keeps its value and focus.
- A replacement stylesheet that fails to load leaves the previous stylesheet in place.
- A saved page or script refreshes an idle page by itself and only shows the Refresh notice while a job runs, a dialog is open or input is unsaved.
- An ordinary launch has no watcher, sends no asset event and never swaps, notifies or reloads.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "dev-panel-reload",
  "sourcePr": 134,
  "archive": "openspec/changes/archive/2026-12-05-dev-panel-reload/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-05-dev-panel-reload/acceptance.md",
  "finalizedDate": "2026-12-05",
  "specBaseSha": "67955bfe47363a2832d74952fc9aecb6cc1a427d",
  "acceptanceScenarios": [
    "Only a developer-mode panel watches its ui folder and sends one coalesced assets-changed event per burst of saves.",
    "A saved panel stylesheet applies without a page reload, and a partly filled field keeps its value and focus.",
    "A replacement stylesheet that fails to load leaves the previous stylesheet in place.",
    "A saved page or script refreshes an idle page by itself and only shows the Refresh notice while a job runs, a dialog is open or input is unsaved.",
    "An ordinary launch has no watcher, sends no asset event and never swaps, notifies or reloads."
  ],
  "archiveDigest": "1c6094dfe4246ba22e7bf86fa54a74a37584cd5df3d8090bf5eb83ff35c76a78",
  "specDigest": "01ed595858d5ef9a1ecc998b9fb7c6510e10cd56c796b47bed445ab9bb7874cc",
  "tasksDigest": "9de0c6955932b2dbd32fd5e39c0305b090e2109999bec298606fcadad0067113",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
