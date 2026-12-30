# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The run stats, saved settings lock and hidden Debug card browser tests send their first event only once the Apps page's event stream is open.
- With the event stream held back, those tests still pass instead of reading a state the page never received.
- Update does not overlap a run or a rebuild says the review opens first and only its Update press is queued, with no other dialog.
- A Debug test holds maintenance as a running app does says the same for a Debug test, matching Review what Update brings.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "update-while-running-opens-review",
  "sourcePr": 733,
  "archive": "openspec/changes/archive/2026-12-30-update-while-running-opens-review/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-update-while-running-opens-review/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "c23d106a06f7f4f15e34c49d97aba3b93cc00024",
  "acceptanceScenarios": [
    "The run stats, saved settings lock and hidden Debug card browser tests send their first event only once the Apps page's event stream is open.",
    "With the event stream held back, those tests still pass instead of reading a state the page never received.",
    "Update does not overlap a run or a rebuild says the review opens first and only its Update press is queued, with no other dialog.",
    "A Debug test holds maintenance as a running app does says the same for a Debug test, matching Review what Update brings."
  ],
  "archiveDigest": "b71d5a285b56cc96ef6f89bafe72058abcaec2531d07d83b0179f401bd561ecb",
  "specDigest": "b813941fe7085a17d1ca5061d657ed8cc24daf511d4e8f93b62feb8add6c363c",
  "tasksDigest": "ec5e5914bec07c69801501f6751940da133f997d1170eda3b3147768bde43a97",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
