# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Renaming a section whose folder another program keeps open past about 0.7 s answers 409 saying another program is using the section folder and to close it.
- The Apps page shows that reason in its Not saved notice, with no error dialog, and the section keeps its old name.
- The section folder and the saved layout stay as they were after a refused rename.
- A section folder released within about 0.7 s is still renamed through the bounded retry.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "refuse-held-section-rename",
  "sourcePr": 546,
  "archive": "openspec/changes/archive/2026-12-25-refuse-held-section-rename/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-refuse-held-section-rename/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "258c963a613269d2a585639fe3d56bc1f36bbab5",
  "acceptanceScenarios": [
    "Renaming a section whose folder another program keeps open past about 0.7 s answers 409 saying another program is using the section folder and to close it.",
    "The Apps page shows that reason in its Not saved notice, with no error dialog, and the section keeps its old name.",
    "The section folder and the saved layout stay as they were after a refused rename.",
    "A section folder released within about 0.7 s is still renamed through the bounded retry."
  ],
  "archiveDigest": "a66465c96b33234930e3b6871dc5d1efebb33cf5da5cbbaed0e0b33a6fbc7af0",
  "specDigest": "2f8a69e464b0f83737dd68cfdcde2c63939d54ecd1d2c310a775b3f7bc572acf",
  "tasksDigest": "cd44f58478e10cc5867ba6708f538751e63456ba76c43ca3ac1b7689b86603a3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
