# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- After an Update, the new page waits for packages and plugins and no longer for the slow host read.
- A changed component source or a finished rebuild is seen at the next readiness check, and unchanged sources are not hashed again.
- A page reloaded during a restart keeps the console drawer on the plugin tab it showed, saying Refreshing.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "show-update-page-sooner",
  "sourcePr": 806,
  "archive": "openspec/changes/archive/2027-01-01-show-update-page-sooner/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-show-update-page-sooner/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "bb1a3fcfdb5ac5224dd84a2607bce7997ec84fcc",
  "acceptanceScenarios": [
    "After an Update, the new page waits for packages and plugins and no longer for the slow host read.",
    "A changed component source or a finished rebuild is seen at the next readiness check, and unchanged sources are not hashed again.",
    "A page reloaded during a restart keeps the console drawer on the plugin tab it showed, saying Refreshing."
  ],
  "archiveDigest": "bb7c199ef95ab7c84579327bdfb2848d316dcd9a3acef894bc29b8db978ab1d0",
  "specDigest": "de949eb6a486d75cfd6fbe384f9143b757c635c8e13c2912513d963f8e6642cf",
  "tasksDigest": "4f95074a5344b3cfb79c72c2116cd95d87c7f9190b8ef4267deebfe5a2c27eec",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
