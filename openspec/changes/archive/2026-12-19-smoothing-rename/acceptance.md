# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- No current page, document, specification or test says Corrective skeleton.
- A preset selecting core/experimental-refiner still loads with settings version 1 and its saved values.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "smoothing-rename",
  "sourcePr": 254,
  "archive": "openspec/changes/archive/2026-12-19-smoothing-rename/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-19-smoothing-rename/acceptance.md",
  "finalizedDate": "2026-12-19",
  "specBaseSha": "af34ef92be693935c9800da12851c8eb2a35caf0",
  "acceptanceScenarios": [
    "No current page, document, specification or test says Corrective skeleton.",
    "A preset selecting core/experimental-refiner still loads with settings version 1 and its saved values."
  ],
  "archiveDigest": "1ef4ffaaff1f9eb0b1bf4439e0de2cfa9fff5684b2296e21c4d1e465ac293113",
  "specDigest": "8077c71f65b93267c914c4371f9828ffa4e3462358014b0e1f173754fec7128b",
  "tasksDigest": "b2008ea4f0f287cf27b83431b03c72872fdf89061e9f34994f5f3d15410523cd",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
