# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The library lock names the take its operation is on and the process and computer holding it.
- A process that ends in Save's metadata stage leaves a lock that explicit recovery of that take releases, publishing the take once.
- Recovery refuses a lock that is live, from another computer, left by another take's operation, empty or unreadable, and leaves it as it is.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "recover-ended-library-lock",
  "sourcePr": 885,
  "archive": "openspec/changes/archive/2027-01-01-recover-ended-library-lock/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-recover-ended-library-lock/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "f2313c3ec9353baeb50f489da9aa89ba6013fe76",
  "acceptanceScenarios": [
    "The library lock names the take its operation is on and the process and computer holding it.",
    "A process that ends in Save's metadata stage leaves a lock that explicit recovery of that take releases, publishing the take once.",
    "Recovery refuses a lock that is live, from another computer, left by another take's operation, empty or unreadable, and leaves it as it is."
  ],
  "archiveDigest": "ed704547231aca5d2e086b5a2f91dbc51f4d8b291c1d14eb2ae05cb40c15f230",
  "specDigest": "06d56d88d29a8eeef091820ec136c6c49231bb2a4e935c253535518f85168ad2",
  "tasksDigest": "d6a0bd56dda7a973dbb528961e9ae3bd5bcf889db8db7bf14db7d156f7f7c740",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
