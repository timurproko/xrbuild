# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Packaged apps keep their data in the shared folder, which is Apps when the setting is blank.
- A name that could leave the local app data folder is refused at Build and ignored by the host.
- An existing target or a failed move leaves the app's earlier folder untouched and in use.
- A second app's host log never replaces the first app's host log.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "shared-app-data-folders",
  "sourcePr": 600,
  "archive": "openspec/changes/archive/2026-12-28-shared-app-data-folders/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-28-shared-app-data-folders/acceptance.md",
  "finalizedDate": "2026-12-28",
  "specBaseSha": "afce83d71cdbfbfd0f1dceeb3868c81cf958c59a",
  "acceptanceScenarios": [
    "Packaged apps keep their data in the shared folder, which is Apps when the setting is blank.",
    "A name that could leave the local app data folder is refused at Build and ignored by the host.",
    "An existing target or a failed move leaves the app's earlier folder untouched and in use.",
    "A second app's host log never replaces the first app's host log."
  ],
  "archiveDigest": "23622c279b6fa2032a125f692692c9353f891d71458c64f74276dc96f431cc5c",
  "specDigest": "11a686dda8e343b5f78097fa6d407cc8756c49e8c42bc7bafa051251c09b8273",
  "tasksDigest": "80d1f006f288a35e7dcf17e54540a8138b24cc72f2264a2d1085038b147f6c9f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
