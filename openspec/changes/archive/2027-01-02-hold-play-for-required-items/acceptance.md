# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- While an app's required item is not ready, Play is disabled and names the item and the tab where it is made ready.
- Only that small tab and its library's tab show a warning dot, and the dots go once the item is ready.
- A run that starts before the page knows is refused and opens the item's small tab without an error window.
- Voice Assistant's Models tab shows missing, downloading and ready voice models, and the old Performance row is gone.
- The voice models question reads Download 725.3 MB and accept the Gemma Terms of Use., with Download and Cancel.
- Debug Tests rows keep names readable at 390 pixels, with every state badge on the right edge.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hold-play-for-required-items",
  "sourcePr": 969,
  "archive": "openspec/changes/archive/2027-01-02-hold-play-for-required-items/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-hold-play-for-required-items/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "9b21d7ecd084b1e3ae5d1a4f5a11707b9781bb5a",
  "acceptanceScenarios": [
    "While an app's required item is not ready, Play is disabled and names the item and the tab where it is made ready.",
    "Only that small tab and its library's tab show a warning dot, and the dots go once the item is ready.",
    "A run that starts before the page knows is refused and opens the item's small tab without an error window.",
    "Voice Assistant's Models tab shows missing, downloading and ready voice models, and the old Performance row is gone.",
    "The voice models question reads Download 725.3 MB and accept the Gemma Terms of Use., with Download and Cancel.",
    "Debug Tests rows keep names readable at 390 pixels, with every state badge on the right edge."
  ],
  "archiveDigest": "d139c546dc659d1a465dc704d7f3baa7abd33785fa7ced7fee7582e8eaad8803",
  "specDigest": "20b12d0db54d55489a6cc0e0e5f57c3003da78844099068396980af0cd921d0c",
  "tasksDigest": "f6ef2ff8e551a05892a007fb6efc0f412fdb99bb63879462ca80e3a931584b81",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
