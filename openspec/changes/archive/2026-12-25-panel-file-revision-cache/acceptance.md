# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A document names its panel files under the current revision path and stays no-store.
- A file under the revision path is sent with immutable caching; the same file at its ordinary path and the API stay no-store.
- An unchanged file keeps its revision across loads; an edit gives a new revision and the previous revision's path answers not found.
- In Chrome, a second load of Hands took all 195 files from cache.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "panel-file-revision-cache",
  "sourcePr": 525,
  "archive": "openspec/changes/archive/2026-12-25-panel-file-revision-cache/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-panel-file-revision-cache/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "292669e4ee9c638ad6aa9bb2608a9389f18bf4f2",
  "acceptanceScenarios": [
    "A document names its panel files under the current revision path and stays no-store.",
    "A file under the revision path is sent with immutable caching; the same file at its ordinary path and the API stay no-store.",
    "An unchanged file keeps its revision across loads; an edit gives a new revision and the previous revision's path answers not found.",
    "In Chrome, a second load of Hands took all 195 files from cache."
  ],
  "archiveDigest": "4bc9b1fd1f1136f7388662016d263b74a4db19b97fa911ee54b6761b7756f2b2",
  "specDigest": "019ec624382c24bda1db2b5a34eb2fd7c102e53a561617b5269f06723151d79e",
  "tasksDigest": "efa944c3f705f011a3351449578ca7029c95b98bdc3a6207a0911436ea0bb7a3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
