# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The project row menu shows Duplicate for live projects with a valid manifest, and hides it for archived or broken ones.
- Duplicate asks for the name like New project and reports a taken name as already existing, writing nothing.
- A duplicate appears in the source's section with its own folder, manifest name, package name and package title.
- The copy's package ID is re-derived or cleared, with no packaging history and no publication route.
- Dependency, build and cache folders, logs, env files and signing identities are not copied, at any depth.
- Hard-linked workspace sources copy as new files; other links refuse the duplicate and leave nothing behind.
- Duplicating a running or busy app, or an archived one, is refused with a conflict.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "app-development-fixes",
  "sourcePr": 216,
  "archive": "openspec/changes/archive/2026-12-14-app-development-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-14-app-development-fixes/acceptance.md",
  "finalizedDate": "2026-12-14",
  "specBaseSha": "d14bfc932878c98f9e997dceea8e15cadb749e20",
  "acceptanceScenarios": [
    "The project row menu shows Duplicate for live projects with a valid manifest, and hides it for archived or broken ones.",
    "Duplicate asks for the name like New project and reports a taken name as already existing, writing nothing.",
    "A duplicate appears in the source's section with its own folder, manifest name, package name and package title.",
    "The copy's package ID is re-derived or cleared, with no packaging history and no publication route.",
    "Dependency, build and cache folders, logs, env files and signing identities are not copied, at any depth.",
    "Hard-linked workspace sources copy as new files; other links refuse the duplicate and leave nothing behind.",
    "Duplicating a running or busy app, or an archived one, is refused with a conflict."
  ],
  "archiveDigest": "2423683be481899f694371996f46a03d77df35363a96586a174cbb6614efdc39",
  "specDigest": "b8cac46c1284cc2d119a562f153f26200d771c0f76f7c425d51185ad18ba2e1c",
  "tasksDigest": "ff9e2137b26f711647773d7687145254616a5c4669c34a75e375fcaf22cd243f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
