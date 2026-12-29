# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Cancel leaves conflicting workspace files unchanged and does not apply the update.
- Update saves the held copies in Git before replacing the conflicting files.
- The conflict dialog shows files, individual changes and the full update log.
- Held updates log the planning details needed to investigate unexpected conflicts.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "update-conflict-choice",
  "sourcePr": 642,
  "archive": "openspec/changes/archive/2026-12-29-update-conflict-choice/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-update-conflict-choice/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "a9db3bd3ede19734e5e4b9c8b04fe76e1cb5cb5a",
  "acceptanceScenarios": [
    "Cancel leaves conflicting workspace files unchanged and does not apply the update.",
    "Update saves the held copies in Git before replacing the conflicting files.",
    "The conflict dialog shows files, individual changes and the full update log.",
    "Held updates log the planning details needed to investigate unexpected conflicts."
  ],
  "archiveDigest": "6cce6e41a0acb40d7e8edc98c8d83ef7def781611e99b3aec3f261af60fbd16f",
  "specDigest": "0bb9c55765ca229f19eca04862fbef707d80713d8744f2af4d66db9f81fa086f",
  "tasksDigest": "203d56ac02d81c9005e4d4e79d7090b0e94249afe6c22c18d90c3811e564337c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
