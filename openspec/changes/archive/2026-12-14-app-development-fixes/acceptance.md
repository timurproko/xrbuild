# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The project row menu shows Duplicate for live projects with a valid manifest, and hides it for archived or broken ones.
- Duplicate asks for the name like New project and reports a taken name as already existing, writing nothing.
- A duplicate appears in the source's section with its own folder, manifest name, package name and package title.
- The copy's package ID is re-derived uniquely or cleared, with no packaging history and no publication route.
- Authored files are kept; dependencies, caches, logs, env and key files, signing identities and build output are not.
- Hard-linked workspace sources copy as new files; other links refuse the duplicate and leave nothing behind.
- Duplicating a running or busy app, or an archived one, is refused with a conflict.
- After New project or Duplicate the new project is selected with its detail pane and run header drawn at once.
- The New project and Duplicate buttons show a spinner and progress label while the server creates the project.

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
    "The copy's package ID is re-derived uniquely or cleared, with no packaging history and no publication route.",
    "Authored files are kept; dependencies, caches, logs, env and key files, signing identities and build output are not.",
    "Hard-linked workspace sources copy as new files; other links refuse the duplicate and leave nothing behind.",
    "Duplicating a running or busy app, or an archived one, is refused with a conflict.",
    "After New project or Duplicate the new project is selected with its detail pane and run header drawn at once.",
    "The New project and Duplicate buttons show a spinner and progress label while the server creates the project."
  ],
  "archiveDigest": "e19db3926d0fc572fc52ed0596814e15307e45f95f4047d62f2dd68c32f5ff10",
  "specDigest": "328b08e5e0569120b68fa5a5727be9e433c04f92334b4a930442aad0213a3a71",
  "tasksDigest": "f64b827d5c7addd18bf26aa139840d03935b5eb77ca405d118e5435b2e273c97",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
