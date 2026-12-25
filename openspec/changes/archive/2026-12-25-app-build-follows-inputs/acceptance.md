# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Saving a launch-only setting or rewriting app.json with the same bytes keeps an app's build current.
- An edited source file, a changed componentLibraries setting or a changed package file makes the build out of date and is named in the reason.
- A receipt without a fingerprint is adopted once when its entry and output still match.
- Rebuild runs the package install only when the package graph, a core copy or a local dependency changed.
- A native plugin source rewritten with the same bytes stays current, and an edited one is outdated.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "app-build-follows-inputs",
  "sourcePr": 548,
  "archive": "openspec/changes/archive/2026-12-25-app-build-follows-inputs/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-app-build-follows-inputs/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "879527a31488dfd300563a6f735a5c369ab1e2ba",
  "acceptanceScenarios": [
    "Saving a launch-only setting or rewriting app.json with the same bytes keeps an app's build current.",
    "An edited source file, a changed componentLibraries setting or a changed package file makes the build out of date and is named in the reason.",
    "A receipt without a fingerprint is adopted once when its entry and output still match.",
    "Rebuild runs the package install only when the package graph, a core copy or a local dependency changed.",
    "A native plugin source rewritten with the same bytes stays current, and an edited one is outdated."
  ],
  "archiveDigest": "cfdcb87e4521a6e565052401b2ef472d3c5459c8fde0617f4e847002fdffed84",
  "specDigest": "cd4652532786b97f9cf8b37f787574353993144931518699c320378ee6016c76",
  "tasksDigest": "e3d7cdced2447664b5fe94f7980437634c2a323f8811c71dfbcd82511b28405d",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
