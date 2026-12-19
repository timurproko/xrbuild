# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With no hands layer on, the default filter keeps the skeleton's shape on fast hand moves.
- Pinch and grab start and end on the same frames as before.
- Setting rigid to false restores the previous per-coordinate filter.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "default-filter-keeps-shape",
  "sourcePr": 265,
  "archive": "openspec/changes/archive/2026-12-19-default-filter-keeps-shape/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-19-default-filter-keeps-shape/acceptance.md",
  "finalizedDate": "2026-12-19",
  "specBaseSha": "bbd778d2f89080fa86caa47b3b0e8b3f379f3f18",
  "acceptanceScenarios": [
    "With no hands layer on, the default filter keeps the skeleton's shape on fast hand moves.",
    "Pinch and grab start and end on the same frames as before.",
    "Setting rigid to false restores the previous per-coordinate filter."
  ],
  "archiveDigest": "5771711f05664ee3ad8a97c81e47e28ecc9e5b42fe4e9099c6c1917efd2f329c",
  "specDigest": "610b5e7c772c933a6b2f7bffc2ab9ed278b4552ec73b339663bf74001483b260",
  "tasksDigest": "277b56f34ec22d1e0380843ae0cd95c0bba4e8438b3d5abdcf5ef80207e8d72e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
