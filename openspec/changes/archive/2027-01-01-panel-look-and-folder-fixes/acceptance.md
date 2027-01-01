# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Pointer's Controller switch reads On or Off on its right and keeps its place and right edge when the word changes.
- A chosen item in the capture, plugin sort, presets, fullscreen screens and product menus looks like a chosen dropdown option.
- The status bar's Panels menu shows the multiple-choice dropdown's checkboxes, and disabled choices keep their look.
- With a Domain set, the folder button opens the Domain's own folder under LocalLow, and is enabled whenever it exists.
- Without a Domain, the folder button opens the app's folder under Local AppData's Apps, and is disabled until it exists.
- A disabled folder button reads Folder not created yet by mouse, keyboard and screen reader, and a press opens nothing.
- The Update label is soft blue and its tooltip reads the Update dialog's header, such as 3 new changes.
- After a Cable or WiFi switch the connection dropdown shows a spinner and no Refreshing pill shows beside Platform.
- The Mouse cursor's Ring preview offers Ring and Ring with dot by pointer and keyboard, saving the same value as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "panel-look-and-folder-fixes",
  "sourcePr": 888,
  "archive": "openspec/changes/archive/2027-01-01-panel-look-and-folder-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-panel-look-and-folder-fixes/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "4c2b9414408f990ebb1991e60b2218ffbefa3018",
  "acceptanceScenarios": [
    "Pointer's Controller switch reads On or Off on its right and keeps its place and right edge when the word changes.",
    "A chosen item in the capture, plugin sort, presets, fullscreen screens and product menus looks like a chosen dropdown option.",
    "The status bar's Panels menu shows the multiple-choice dropdown's checkboxes, and disabled choices keep their look.",
    "With a Domain set, the folder button opens the Domain's own folder under LocalLow, and is enabled whenever it exists.",
    "Without a Domain, the folder button opens the app's folder under Local AppData's Apps, and is disabled until it exists.",
    "A disabled folder button reads Folder not created yet by mouse, keyboard and screen reader, and a press opens nothing.",
    "The Update label is soft blue and its tooltip reads the Update dialog's header, such as 3 new changes.",
    "After a Cable or WiFi switch the connection dropdown shows a spinner and no Refreshing pill shows beside Platform.",
    "The Mouse cursor's Ring preview offers Ring and Ring with dot by pointer and keyboard, saving the same value as before."
  ],
  "archiveDigest": "d10825c7b84d5a083e0ff6c36c5900eec1c583b8811655ec5b7bb13a837f28ac",
  "specDigest": "41f515e5793cf5a73c1f97648ed9101a37c4a3cdc7dd3ccfbac9a7fbcde0a91c",
  "tasksDigest": "9259c8a2005d9cc2f79255889f97e52f55217c026cfcd92055a63e281724e23c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
