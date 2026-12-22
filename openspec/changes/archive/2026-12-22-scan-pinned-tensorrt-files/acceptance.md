# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A staged pinned NVIDIA TensorRT file passes the check it is excused from.
- The same name with other bytes, or the same bytes under another name, gets the full scan.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "scan-pinned-tensorrt-files",
  "sourcePr": 401,
  "archive": "openspec/changes/archive/2026-12-22-scan-pinned-tensorrt-files/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-scan-pinned-tensorrt-files/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "549dad34dbdf53c7494b7aa7e615271e7460e93e",
  "acceptanceScenarios": [
    "A staged pinned NVIDIA TensorRT file passes the check it is excused from.",
    "The same name with other bytes, or the same bytes under another name, gets the full scan."
  ],
  "archiveDigest": "a3798fc5174d3e1cb9c6a310f44a09fd5caa4abb9ccbd5fba8636f1d209ab856",
  "specDigest": "e897ef0ac453a92f7c72740064151bdfad82f6b1f739d44bd1332135f2515590",
  "tasksDigest": "7b5d71ca6319b4b47e0d2337d9f9f5dee65868d95ae88fe477d3127f5dd7b4fc",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
