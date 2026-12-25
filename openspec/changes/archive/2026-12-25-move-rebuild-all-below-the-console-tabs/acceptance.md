# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Rebuild all stays in the same place at the bottom of the More menu as console tabs are added.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "move-rebuild-all-below-the-console-tabs",
  "sourcePr": 531,
  "archive": "openspec/changes/archive/2026-12-25-move-rebuild-all-below-the-console-tabs/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-move-rebuild-all-below-the-console-tabs/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "5bb1843d93a9f053d59108ac11be7f19cb328540",
  "acceptanceScenarios": [
    "Rebuild all stays in the same place at the bottom of the More menu as console tabs are added."
  ],
  "archiveDigest": "e7687a4ba766601558d869b16dd7fb43831f7dd3badff3f8941f7f246d1659b2",
  "specDigest": "a654526e35f70e7217909cf59be13e48abbdec83fa47a256f3bf803354034f92",
  "tasksDigest": "948123a52db017de5b168765e651e1734b6f2ca66ce35c07ed19480922f1f002",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
