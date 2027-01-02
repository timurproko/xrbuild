# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The old panel refuses changed executed modules while their tabs and run controls remain visible and disabled.
- The replacement restores available contributions or removes those no longer present, and failed restarts release retired contributions.
- A browser regression exercises the changed module, retired route, replacement, and failed restart.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-changed-extension-controls",
  "sourcePr": 925,
  "archive": "openspec/changes/archive/2027-01-01-keep-changed-extension-controls/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-keep-changed-extension-controls/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "18078ac6420f24949378144b8af74c1a406b5d4c",
  "acceptanceScenarios": [
    "The old panel refuses changed executed modules while their tabs and run controls remain visible and disabled.",
    "The replacement restores available contributions or removes those no longer present, and failed restarts release retired contributions.",
    "A browser regression exercises the changed module, retired route, replacement, and failed restart."
  ],
  "archiveDigest": "f998527ff4d96d6cf1b8cd80c6899e1c61e5d1980f02cbeb40140393d513c737",
  "specDigest": "2ae051a84507e740156504166a2c6a1b26a937ca3583fd160509b32a3fadfd08",
  "tasksDigest": "0ab12ab61723f66a4a32e5cf3e9944828df994c8156a69ec4ff3cdb2d483d23a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
