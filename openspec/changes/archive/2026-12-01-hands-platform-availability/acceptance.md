# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Hand availability per platform comes from one shared rule used by the inventory, runs, previews and publications.
- A Browser preview or publication with a Desktop-only Hands provider runs without hand input and logs why once.
- A Desktop run with a Browser-only provider, or with a missing or unavailable provider, still refuses with its reason.
- The Input field names Hands unavailable on a platform its provider does not run on, with the reason as a hint.
- Switching an app between Desktop and Browser keeps its saved Hand input and offers Hands again on Desktop.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hands-platform-availability",
  "sourcePr": 103,
  "archive": "openspec/changes/archive/2026-12-01-hands-platform-availability/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-01-hands-platform-availability/acceptance.md",
  "finalizedDate": "2026-12-01",
  "specBaseSha": "1751846da23f82cb223fdf03ff87775f545d7774",
  "acceptanceScenarios": [
    "Hand availability per platform comes from one shared rule used by the inventory, runs, previews and publications.",
    "A Browser preview or publication with a Desktop-only Hands provider runs without hand input and logs why once.",
    "A Desktop run with a Browser-only provider, or with a missing or unavailable provider, still refuses with its reason.",
    "The Input field names Hands unavailable on a platform its provider does not run on, with the reason as a hint.",
    "Switching an app between Desktop and Browser keeps its saved Hand input and offers Hands again on Desktop."
  ],
  "archiveDigest": "23624c2146d7085ca7b527fbfd14d6a19c8ba08fbed1a57d94cf658ae99bb8ee",
  "specDigest": "97ee6cbe36adf6027b9c070e8b5e335814ce595ae221a401b24fc90d30d57c51",
  "tasksDigest": "02194cecc07257f73aab2f4d2d4aeef926440c51f76b0de0b4d8208a5d64d38b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
