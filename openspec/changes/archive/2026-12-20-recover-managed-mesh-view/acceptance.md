# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A stale managed mesh view resumes accepting recorded hand frames without replacing its gateway.
- Retry clears a stale view and refuses an already retired gateway.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "recover-managed-mesh-view",
  "sourcePr": 321,
  "archive": "openspec/changes/archive/2026-12-20-recover-managed-mesh-view/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-recover-managed-mesh-view/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "f78259121eb396f37defb666749ce0d895526c39",
  "acceptanceScenarios": [
    "A stale managed mesh view resumes accepting recorded hand frames without replacing its gateway.",
    "Retry clears a stale view and refuses an already retired gateway."
  ],
  "archiveDigest": "00d026957bb3313d57547064c92e66575923c067ffed91d4beedaea505d71943",
  "specDigest": "514978c85821a4b6b9bb95582f1c7c9e7cb86e3cdd87f4ea32239c536f83a57a",
  "tasksDigest": "51ee346d65cb019c68a33b22eef6d1d23c19200266365fd0818a2e0f5b637a19",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
