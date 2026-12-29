# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A panel server file that imports a higher layer fails the layer test, naming its file, line and layers.
- An unlisted core source file over 800 lines fails the size budget test, naming its file and line count.
- A listed file that passes its ceiling fails the size budget test.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "module-boundaries-guardrails",
  "sourcePr": 601,
  "archive": "openspec/changes/archive/2026-12-28-module-boundaries-guardrails/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-28-module-boundaries-guardrails/acceptance.md",
  "finalizedDate": "2026-12-28",
  "specBaseSha": "3a6c31de1fec6da4b94bf0fcf2e6ba0219dafe7c",
  "acceptanceScenarios": [
    "A panel server file that imports a higher layer fails the layer test, naming its file, line and layers.",
    "An unlisted core source file over 800 lines fails the size budget test, naming its file and line count.",
    "A listed file that passes its ceiling fails the size budget test."
  ],
  "archiveDigest": "5029b7bbbd7c18411fdebfa7dddf024a3ec05b2b5a73312a17b9cc17a02bd56e",
  "specDigest": "3216144d29a2fc639b5b4ed6cca4675d1acc12fcdf9863ea32c7a8a50a76715b",
  "tasksDigest": "dd93d3eb52368d2da306b783b2911edad036744221d5baf4d52d220b8c5a9d58",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
