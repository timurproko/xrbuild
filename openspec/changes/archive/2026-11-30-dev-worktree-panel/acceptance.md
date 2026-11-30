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
  "specBaseSha": "5dade3cecc8a45687a2fe6dd8792e6c7cea4d79a",
  "acceptanceScenarios": [
    "Saving a file under packages/runtime while UI Kit runs with Dev server checked reloads the running app without a rebuild.",
    "The run log names the live runtime link and each mirrored runtime file.",
    "After live edits the next Run or Build of that app accepts its runtime copy without an integrity error.",
    "Built runs, packaging and custom projects' own runtime copies are never written by the mirror.",
    "pnpm panel:repo in a development worktree opens the main checkout's private workspace with every private plugin.",
    "A worktree with its own private workspace, and absolute workspace paths, keep their selection."
  ],
  "archiveDigest": "4c7e5d5c7c24383c4152f1f804bb1a3e809112828db22aced61e226266eee4b3",
  "specDigest": "cbab1faf5e717b5bb714f31704f8281e981b4046101ea512d479cdace2117f02",
  "tasksDigest": "b92069816e783c426e776cedce124c4e8799f1afdc1a945895a9cf0b24a13ed9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
