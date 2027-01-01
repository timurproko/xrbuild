# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A file whose process exits while a detached process it started holds its output fails at its deadline, naming the file and the ended process.
- The files queued after a held file run, and a file that finished before its deadline is not failed.
- A control-panel group that stalls fails its test step before the 30-minute job limit and still uploads its failed tests.
- Package test runs that start together record their test processes in their run markers without the EPERM message.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "name-held-control-panel-test-files",
  "sourcePr": 884,
  "archive": "openspec/changes/archive/2027-01-01-name-held-control-panel-test-files/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-name-held-control-panel-test-files/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "ec7cbeda15397188eabc9a224e317ff538acaf39",
  "acceptanceScenarios": [
    "A file whose process exits while a detached process it started holds its output fails at its deadline, naming the file and the ended process.",
    "The files queued after a held file run, and a file that finished before its deadline is not failed.",
    "A control-panel group that stalls fails its test step before the 30-minute job limit and still uploads its failed tests.",
    "Package test runs that start together record their test processes in their run markers without the EPERM message."
  ],
  "archiveDigest": "d85e5cc2ec43e1ede9e108b6f17687d2174bb3dbc010332f135f30c1a95068bf",
  "specDigest": "d7794cb3e20cb5cfe7dafe596f56011c605f1d3fdade02a90c93e352dc8591dc",
  "tasksDigest": "206da0723575376233582aaef041092ae13533b3afb2261c1fe94d200a3cbc85",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
