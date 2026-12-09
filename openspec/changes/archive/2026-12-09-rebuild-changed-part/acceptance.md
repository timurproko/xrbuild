# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- An embedded app file change leaves application components current: no Rebuild needed notice, no Publish or Build lock, no restart.
- A plugin file change rebuilds application components, building only plugin packages and the packages they depend on.
- An app's cached build and working copy stay current when another app or a plugin changes, and go stale when a package it depends on changes.
- Files of no package, the lock file, the dependency pins and the recipe version still make components and every app build stale.
- XRB_REBUILD_SCOPE=whole reproduces the one fingerprint of before exactly; units is the development panel's default.
- A guard test fails when a panel build source file changes without a decision about COMPONENT_RECIPE.
- Per-package results equal a build from zero in the four benchmark cases, in the public Node tests lane.
- In the benchmark a Rebuild after an app file change takes 2.5 s instead of 24.6 s, and after a plugin file change 16.9 s instead of 24.8 s.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "rebuild-changed-part",
  "sourcePr": 156,
  "archive": "openspec/changes/archive/2026-12-09-rebuild-changed-part/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-rebuild-changed-part/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "eaf5399ad4fcc265e9212104a6bc41dfc4525cd5",
  "acceptanceScenarios": [
    "An embedded app file change leaves application components current: no Rebuild needed notice, no Publish or Build lock, no restart.",
    "A plugin file change rebuilds application components, building only plugin packages and the packages they depend on.",
    "An app's cached build and working copy stay current when another app or a plugin changes, and go stale when a package it depends on changes.",
    "Files of no package, the lock file, the dependency pins and the recipe version still make components and every app build stale.",
    "XRB_REBUILD_SCOPE=whole reproduces the one fingerprint of before exactly; units is the development panel's default.",
    "A guard test fails when a panel build source file changes without a decision about COMPONENT_RECIPE.",
    "Per-package results equal a build from zero in the four benchmark cases, in the public Node tests lane.",
    "In the benchmark a Rebuild after an app file change takes 2.5 s instead of 24.6 s, and after a plugin file change 16.9 s instead of 24.8 s."
  ],
  "archiveDigest": "5eaaa2340025af6244f846131d6985522ba43eddc05eebe3bf1bda902c51b2d9",
  "specDigest": "5918333e85e38eea8884a3366ad4c5e8716a3769a3817cf127d50eeb71bc8b07",
  "tasksDigest": "1ab5a12c3aa0f36c306abce33ec33cd0140ce09cb0c4263792757c16ba1a9ee4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
