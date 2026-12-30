# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Assigned packages select a domain-specific LocalLow location and unassigned packages select a Local Apps location.
- Unsafe or foreign package destinations are refused without migrating files from another root.
- Installed-package capture selects fresh host logs for either new storage layout.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "group-windows-package-data",
  "sourcePr": 671,
  "archive": "openspec/changes/archive/2026-12-30-group-windows-package-data/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-group-windows-package-data/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "32af6a3cf08ed7077a26f8306635d0c34f8be7bf",
  "acceptanceScenarios": [
    "Assigned packages select a domain-specific LocalLow location and unassigned packages select a Local Apps location.",
    "Unsafe or foreign package destinations are refused without migrating files from another root.",
    "Installed-package capture selects fresh host logs for either new storage layout."
  ],
  "archiveDigest": "853666dd4c63ebf2e9e8477c3051e63b50aede50449ff329f86b288582d46093",
  "specDigest": "b856bc7c962ed8079fa65a60f86ecd2d01ccbf9815593090b2af3ae06085e401",
  "tasksDigest": "860bcca0511c67d341b32170e39f1f94a57ec017ea30be227128e9302653f725",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
