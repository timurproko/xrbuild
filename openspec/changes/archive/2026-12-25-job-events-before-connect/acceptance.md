# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A package line and stage change sent before the Apps page's event stream opens show in the package dialog once it connects.
- A package build that fails while the Apps page's event stream reconnects shows as failed, with its failure line, once it reconnects.
- A page whose jobs did not change since its jobs read gets no job event when its event stream connects.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "job-events-before-connect",
  "sourcePr": 565,
  "archive": "openspec/changes/archive/2026-12-25-job-events-before-connect/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-job-events-before-connect/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "2a12b0701e760ac014cd865d481b4ad0e046cb1b",
  "acceptanceScenarios": [
    "A package line and stage change sent before the Apps page's event stream opens show in the package dialog once it connects.",
    "A package build that fails while the Apps page's event stream reconnects shows as failed, with its failure line, once it reconnects.",
    "A page whose jobs did not change since its jobs read gets no job event when its event stream connects."
  ],
  "archiveDigest": "c2631f895bdf1cc1387cfff51e470a32713588e49914d03b0a7cf0c192974fd2",
  "specDigest": "ca55fabbc79c085a975f39d01c87a4d18a89553d8f266eb22146cce8fc1681bf",
  "tasksDigest": "26961712afdab10556968b08ec3174125911e38f48a8490872041a15ddc56d96",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
