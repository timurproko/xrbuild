# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A finalized run keeps report.json, its logs and exports in one folder named for its test and run, with no journal, evidence or copy receipt left.
- Runs saved in the earlier two-folder layout list, open, zip and delete as before after the first start, and the emptied earlier folders are gone.
- A Recorder take that does not open again is in report.json with its reason, and the run reads incomplete.
- A state read with 100 saved results and no change since the last read opens no saved file.
- The Quest connection dialog names each Cable wait, such as Cable: asleep, 20 s, instead of the last answer.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-tests-one-run-folder",
  "sourcePr": 819,
  "archive": "openspec/changes/archive/2027-01-01-debug-tests-one-run-folder/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-debug-tests-one-run-folder/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "d359c1aa906247d34f441420d542ff11a528a7ec",
  "acceptanceScenarios": [
    "A finalized run keeps report.json, its logs and exports in one folder named for its test and run, with no journal, evidence or copy receipt left.",
    "Runs saved in the earlier two-folder layout list, open, zip and delete as before after the first start, and the emptied earlier folders are gone.",
    "A Recorder take that does not open again is in report.json with its reason, and the run reads incomplete.",
    "A state read with 100 saved results and no change since the last read opens no saved file.",
    "The Quest connection dialog names each Cable wait, such as Cable: asleep, 20 s, instead of the last answer."
  ],
  "archiveDigest": "5dc442a6a5ff299d6c532e3fdbc97c729059de39d6c7a567883b3f4008394ee3",
  "specDigest": "8b2d8bb01b0af2f68447ba0eec14043808bbef4e86f586dbb1b173d810fde255",
  "tasksDigest": "a6ce4830e1d1cb3e1f8e7a1f3723be29083b9124e2429dab741bcc3ffa1af28b",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
