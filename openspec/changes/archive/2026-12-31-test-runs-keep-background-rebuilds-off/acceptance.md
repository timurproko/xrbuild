# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A plain `node --test` run of the control panel starts no background rebuild unless `XRB_BACKGROUND_REBUILD=on` is set.
- Outside test runs, the person's saved background rebuild setting still decides.
- Managed test runs keep the same off default.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "test-runs-keep-background-rebuilds-off",
  "sourcePr": 803,
  "archive": "openspec/changes/archive/2026-12-31-test-runs-keep-background-rebuilds-off/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-test-runs-keep-background-rebuilds-off/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "bb1a3fcfdb5ac5224dd84a2607bce7997ec84fcc",
  "acceptanceScenarios": [
    "A plain `node --test` run of the control panel starts no background rebuild unless `XRB_BACKGROUND_REBUILD=on` is set.",
    "Outside test runs, the person's saved background rebuild setting still decides.",
    "Managed test runs keep the same off default."
  ],
  "archiveDigest": "f162b35d020b0b83bcba221ab5830cff810b0d9b2804ca78800637b3706ddf0c",
  "specDigest": "443b1ea7f8c6f8592d6ab81e433921f9d43a5930ccfa541d14eab88614620df9",
  "tasksDigest": "f2f7077075992a720db1f39354a741c695d5b0c7813280407d084edf56f675a0",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
