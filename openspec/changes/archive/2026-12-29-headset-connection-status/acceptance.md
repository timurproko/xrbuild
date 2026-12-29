# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A brief missed cable read or optional runtime delay does not make an authorized headset look unplugged.
- Play checks the cable again after an inconclusive inventory and only opens the app on a fresh authorized transport.
- A connected Quest that reports sleep shows Asleep; a confirmed unplug still shows Disconnected.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-connection-status",
  "sourcePr": 667,
  "archive": "openspec/changes/archive/2026-12-29-headset-connection-status/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-headset-connection-status/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "80d4f4eaae0e2d5b93fe41ff866673d5b03e166a",
  "acceptanceScenarios": [
    "A brief missed cable read or optional runtime delay does not make an authorized headset look unplugged.",
    "Play checks the cable again after an inconclusive inventory and only opens the app on a fresh authorized transport.",
    "A connected Quest that reports sleep shows Asleep; a confirmed unplug still shows Disconnected."
  ],
  "archiveDigest": "8a4eb4d1285aea18a71e7a9491c37f45a1fb5add291b3d6cf5e7676fa0cd2f35",
  "specDigest": "406e9d10a8265a7d9911aae42f924a5a0917eb23fdd1f7031e4a7669658d2f28",
  "tasksDigest": "a5903bf58ec9e1abbc7dcf2eddd95513a5cba31a4a86aac744d38db90a44cc9d",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
