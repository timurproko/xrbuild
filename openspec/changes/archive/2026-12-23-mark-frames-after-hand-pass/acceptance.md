# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Plugins built for ABI 1.4 still load and read their own members unchanged.
- A frame started for a published hand pass reads 1; clock, Render-floor and publish-wait frames read 0.
- The real host reported every page frame as 0 where no hand timing is published.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "mark-frames-after-hand-pass",
  "sourcePr": 424,
  "archive": "openspec/changes/archive/2026-12-23-mark-frames-after-hand-pass/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-mark-frames-after-hand-pass/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "9948498af1d5213fe1522d71ea40fec00a5ce57e",
  "acceptanceScenarios": [
    "Plugins built for ABI 1.4 still load and read their own members unchanged.",
    "A frame started for a published hand pass reads 1; clock, Render-floor and publish-wait frames read 0.",
    "The real host reported every page frame as 0 where no hand timing is published."
  ],
  "archiveDigest": "dda66264690c0e506ddb020f1ed81a8a1d9f5119690791839d0fcded2238550b",
  "specDigest": "ea9bee41cf80b9d8d8b990788c27e3107d650f7d1732fcffe9f0727bd3c6e6a0",
  "tasksDigest": "e3cee91e2a6038b7ac9afc77264564f8782c0c62cfc84713d2554ff2f19a5591",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
