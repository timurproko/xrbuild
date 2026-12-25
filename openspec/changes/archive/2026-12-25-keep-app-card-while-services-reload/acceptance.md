# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- While plugin services reload, the card keeps every platform, Embedded, the package title and version, the Builds list and the Publish tab.
- Build and Publish are disabled and say Refreshing until the services return, then work again without a page reload.
- While a rebuild is pending, Publish and Build stay drawn; their actions say they are available after the rebuild.
- A page opened while a rebuild is pending shows the same card this browser showed before.
- Headset Build without a live publication shows the sentence in a yellow warning row and no button.
- Headset Run shows grey Disconnected or green Connected, and a WiFi checkbox on the right chooses the connection.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-app-card-while-services-reload",
  "sourcePr": 560,
  "archive": "openspec/changes/archive/2026-12-25-keep-app-card-while-services-reload/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-keep-app-card-while-services-reload/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "879527a31488dfd300563a6f735a5c369ab1e2ba",
  "acceptanceScenarios": [
    "While plugin services reload, the card keeps every platform, Embedded, the package title and version, the Builds list and the Publish tab.",
    "Build and Publish are disabled and say Refreshing until the services return, then work again without a page reload.",
    "While a rebuild is pending, Publish and Build stay drawn; their actions say they are available after the rebuild.",
    "A page opened while a rebuild is pending shows the same card this browser showed before.",
    "Headset Build without a live publication shows the sentence in a yellow warning row and no button.",
    "Headset Run shows grey Disconnected or green Connected, and a WiFi checkbox on the right chooses the connection."
  ],
  "archiveDigest": "6118626c70636bef0c3168e41bf99c1433ff9f475ffb6e3aa00bcb3abca54d0d",
  "specDigest": "26a39daaffcc81679c7c4c0f16eac0fcf14c7ee5f641e8b0ac185516c2117ec6",
  "tasksDigest": "a8d10a68a10921ee18391c90bb1ee63de7965326501017c489cebf50affe1c14",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
