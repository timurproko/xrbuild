# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A failed scheduled run opens one draft fix pull request labelled nightly-failure that names the failing tests and carries their log lines.
- A new nightly failure comments the first failing merge of each bisected test file, or the reason the bisect was inconclusive.
- Each failing test job uploads failed-tests.json for later automation.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "nightly-regression-triage",
  "sourcePr": 461,
  "archive": "openspec/changes/archive/2026-12-23-nightly-regression-triage/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-nightly-regression-triage/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "3fea77d00af4eb3103b0addbe74289e59862c3bf",
  "acceptanceScenarios": [
    "A failed scheduled run opens one draft fix pull request labelled nightly-failure that names the failing tests and carries their log lines.",
    "A new nightly failure comments the first failing merge of each bisected test file, or the reason the bisect was inconclusive.",
    "Each failing test job uploads failed-tests.json for later automation."
  ],
  "archiveDigest": "1fcffe0dbfcfecd2f112a5a46eb8c12e52c0f94aaf25a7321aa343245ea9bf28",
  "specDigest": "93a482d8fcfc12c8a2bfe78dfb82e70c946d04119b4a7a05590ae6d33fc26950",
  "tasksDigest": "a62cc8ff84ed040dccd7e3d249f8b959315a61f750bb87c2c4f5ada7cbf08855",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
