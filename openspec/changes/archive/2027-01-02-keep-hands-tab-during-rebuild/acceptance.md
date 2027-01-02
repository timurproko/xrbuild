# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- While plugins rebuild, a Desktop app keeps its Hands tab, and Input keeps Hands checked, disabled and reading Refreshing.
- While plugins rebuild, a Browser app whose tracker runs natively only shows no Hands tab, and Input stays enabled without Hands.
- Once the rebuild ends and the plugins are read again, the Hands tab and Input follow the new plugin list.
- The Hands page's Skeleton provider keeps its chosen provider, disabled and reading Refreshing, while a rebuild hides it.
- No saved Input or hand provider changes while plugins rebuild.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-hands-tab-during-rebuild",
  "sourcePr": 970,
  "archive": "openspec/changes/archive/2027-01-02-keep-hands-tab-during-rebuild/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-keep-hands-tab-during-rebuild/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "80dacc06d56e7023222b011ba9890c53ccce02ae",
  "acceptanceScenarios": [
    "While plugins rebuild, a Desktop app keeps its Hands tab, and Input keeps Hands checked, disabled and reading Refreshing.",
    "While plugins rebuild, a Browser app whose tracker runs natively only shows no Hands tab, and Input stays enabled without Hands.",
    "Once the rebuild ends and the plugins are read again, the Hands tab and Input follow the new plugin list.",
    "The Hands page's Skeleton provider keeps its chosen provider, disabled and reading Refreshing, while a rebuild hides it.",
    "No saved Input or hand provider changes while plugins rebuild."
  ],
  "archiveDigest": "a2ca501e0cc1b81f1c81c71c425d9c5f82df09ef48b4fb7fad0408b051de5e9c",
  "specDigest": "9ad1956c5107dfd47efb0fd79c2491a6ec89997c22339248b1ac97345d81cff4",
  "tasksDigest": "4786dfcd35329a00ec25becbc74c3d6a7e6f0d1ffed402de909006e75cd5bbac",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
