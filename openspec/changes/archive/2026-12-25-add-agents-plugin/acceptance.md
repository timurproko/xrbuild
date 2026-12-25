# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Provider keys never reach plugin settings, pages, logs, jobs or packages.
- An app with AI allowed gets answers only within its token and call limits.
- Switching key storage keeps or moves keys without showing them again.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-agents-plugin",
  "sourcePr": 529,
  "archive": "openspec/changes/archive/2026-12-25-add-agents-plugin/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-add-agents-plugin/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "538e2e2d39f2433abc981e9ce3ef009e36ccccd4",
  "acceptanceScenarios": [
    "Provider keys never reach plugin settings, pages, logs, jobs or packages.",
    "An app with AI allowed gets answers only within its token and call limits.",
    "Switching key storage keeps or moves keys without showing them again."
  ],
  "archiveDigest": "93739c5164a1d3dfd66d3010aa779a88a01a9507d9de99f316c9b9899280d47a",
  "specDigest": "8fe9c2c6dcdc4c1763b0a0b29f8c12784d22132cb67735e02e5df9368d494a72",
  "tasksDigest": "483e095a64febd3ecf2e83bfe6d67f088ac596776a4b7018ec364792d71a6c0e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
