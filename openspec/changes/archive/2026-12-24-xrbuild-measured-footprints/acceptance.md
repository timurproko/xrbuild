# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Every control-panel group uploads the duration it measured for each file, and the planner step reads the committed duration map.
- The nightly adds the repository files a browser test's page was served to that test's footprint.
- The nightly records footprints for the Node tests and the embedded owner tests, naming embedded sources by repository path.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "xrbuild-measured-footprints",
  "sourcePr": 512,
  "archive": "openspec/changes/archive/2026-12-24-xrbuild-measured-footprints/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-xrbuild-measured-footprints/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "7e1d3d25b3d72368251e1ad197cbbae131e9e800",
  "acceptanceScenarios": [
    "Every control-panel group uploads the duration it measured for each file, and the planner step reads the committed duration map.",
    "The nightly adds the repository files a browser test's page was served to that test's footprint.",
    "The nightly records footprints for the Node tests and the embedded owner tests, naming embedded sources by repository path."
  ],
  "archiveDigest": "1b3c1f03b979bb0b772bd4e98b5d9f9290038edf89f494328a4e13c88ab57194",
  "specDigest": "c8a0b4d2ed1174b3c6d80362fa96f36693d0f4bc358fa283d48e07bc82637342",
  "tasksDigest": "6d4fc57b6a72958e7758dcf6760e5dbdf56a0e536e734d8bc883949ae1b133e4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
