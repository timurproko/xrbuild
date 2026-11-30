# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Saving a file under packages/runtime while UI Kit runs with Dev server checked reloads the running app without a rebuild.
- The run log names the live runtime link and each mirrored runtime file.
- After live edits the next Run or Build of that app accepts its runtime copy without an integrity error.
- Built runs, packaging and custom projects' own runtime copies are never written by the mirror.
- pnpm panel:repo in a development worktree opens the main checkout's private workspace with every private plugin.
- A worktree with its own private workspace, and absolute workspace paths, keep their selection.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "dev-worktree-panel",
  "sourcePr": 93,
  "archive": "openspec/changes/archive/2026-11-30-dev-worktree-panel/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-30-dev-worktree-panel/acceptance.md",
  "finalizedDate": "2026-11-30",
  "specBaseSha": "3573b8525cf7948128d05d12a27d443e2fd2d14a",
  "acceptanceScenarios": [
    "Saving a file under packages/runtime while UI Kit runs with Dev server checked reloads the running app without a rebuild.",
    "The run log names the live runtime link and each mirrored runtime file.",
    "After live edits the next Run or Build of that app accepts its runtime copy without an integrity error.",
    "Built runs, packaging and custom projects' own runtime copies are never written by the mirror.",
    "pnpm panel:repo in a development worktree opens the main checkout's private workspace with every private plugin.",
    "A worktree with its own private workspace, and absolute workspace paths, keep their selection."
  ],
  "archiveDigest": "25d4890bed3e0945ec5d0839bc5885064b6eb7289a16b2a30740398c59550f0e",
  "specDigest": "941f7cc5d3f98228e7d54c13551c6f011e0bff78ba29ba16c419022592944099",
  "tasksDigest": "b92069816e783c426e776cedce124c4e8799f1afdc1a945895a9cf0b24a13ed9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
