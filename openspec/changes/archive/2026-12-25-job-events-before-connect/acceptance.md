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
  "specBaseSha": "28ce8edb7d1cb11c9ef5b6147fd84736353d7159",
  "acceptanceScenarios": [
    "A package line and stage change sent before the Apps page's event stream opens show in the package dialog once it connects.",
    "A package build that fails while the Apps page's event stream reconnects shows as failed, with its failure line, once it reconnects.",
    "A page whose jobs did not change since its jobs read gets no job event when its event stream connects."
  ],
  "archiveDigest": "c1216d396d0018bfba33bea02e20ad033073061192159b764656eac207cad921",
  "specDigest": "3a76d34978c294a4c0ead20bc81a38ce27205ef5aac80626550574ff39900798",
  "tasksDigest": "c5e868e35d6e1143bd9f614ba9af44f65bd0625da3fefd76082174665011bf1e",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
