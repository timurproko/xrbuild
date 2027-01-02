# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The App card shows General, Audio, Performance and Debug with two switches sharing a column.
- Missing or downloading models put the warning dot on Performance and on the tab holding it.
- An app.json that still saves a Voice value opens without an error.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "voice-settings-small-tabs",
  "sourcePr": 920,
  "archive": "openspec/changes/archive/2027-01-01-voice-settings-small-tabs/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-voice-settings-small-tabs/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "18078ac6420f24949378144b8af74c1a406b5d4c",
  "acceptanceScenarios": [
    "The App card shows General, Audio, Performance and Debug with two switches sharing a column.",
    "Missing or downloading models put the warning dot on Performance and on the tab holding it.",
    "An app.json that still saves a Voice value opens without an error."
  ],
  "archiveDigest": "0aab8b97e486f74fe8013f98a57589d1f0c6dbed3049419a9e346a7da38818ec",
  "specDigest": "c4bdacccf9559aa43d3425139cd1d49d926e540ae491aa1e351a00bc5af87e90",
  "tasksDigest": "aefc997f98f57a606bb258cf7a128b14d0c8512c1b45e9c2c9e28d021687a14f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
