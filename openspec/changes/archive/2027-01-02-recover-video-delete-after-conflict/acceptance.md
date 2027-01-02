# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Recordings still lists other takes after a Delete ends between its two renames; explicit recovery restores the take or finishes a committed Delete.
- Explicit recovery releases a legacy journal claim only for the named take and an ended local holder, with the same lock order as serialized Delete.
- Recorder startup leaves non-UUID partial folders untouched and continues removing eligible journals of deleted takes.
- After video Delete is interrupted, recovery finishes only the matching ended local Delete while keeping the other clips listed.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "recover-video-delete-after-conflict",
  "sourcePr": 947,
  "archive": "openspec/changes/archive/2027-01-02-recover-video-delete-after-conflict/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-recover-video-delete-after-conflict/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "4f015a4fdfa2d0ae6fea8a64f99bc73725b5815c",
  "acceptanceScenarios": [
    "Recordings still lists other takes after a Delete ends between its two renames; explicit recovery restores the take or finishes a committed Delete.",
    "Explicit recovery releases a legacy journal claim only for the named take and an ended local holder, with the same lock order as serialized Delete.",
    "Recorder startup leaves non-UUID partial folders untouched and continues removing eligible journals of deleted takes.",
    "After video Delete is interrupted, recovery finishes only the matching ended local Delete while keeping the other clips listed."
  ],
  "archiveDigest": "d917b40b69dced1cebe818375072d8f14959669daf72addea18b676f8b19c84a",
  "specDigest": "c5051bd51f64d250dad51c9068cc9ab391e9975c358abbb3fce40c6c28d865f3",
  "tasksDigest": "67b5e413f837663ab06e7ec99b1961f199c3215b144a7ceea0bcd281cda9556a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
