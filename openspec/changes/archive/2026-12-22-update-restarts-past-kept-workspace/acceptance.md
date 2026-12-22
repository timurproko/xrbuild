# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- An Update that advances core while the workspace stays on its branch restarts the panel by itself, after any app run or recording ends.
- No attention dialog opens for a workspace kept on its branch; a warning notice names the branch and why, with Details and a Logs line.
- Updating again with nothing new and a kept workspace reads Already up to date with Close; no attention dialog opens.
- An older panel's report of a kept workspace alone shows the attention dialog with Close, and Restart when needed, but no Retry.
- The workspace branch, head and uncommitted files stay exactly as they were.
- A core that cannot update, a conflict, a diverged branch or a failed build still fails the Update and opens the attention dialog.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "update-restarts-past-kept-workspace",
  "sourcePr": 387,
  "archive": "openspec/changes/archive/2026-12-22-update-restarts-past-kept-workspace/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-update-restarts-past-kept-workspace/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "549dad34dbdf53c7494b7aa7e615271e7460e93e",
  "acceptanceScenarios": [
    "An Update that advances core while the workspace stays on its branch restarts the panel by itself, after any app run or recording ends.",
    "No attention dialog opens for a workspace kept on its branch; a warning notice names the branch and why, with Details and a Logs line.",
    "Updating again with nothing new and a kept workspace reads Already up to date with Close; no attention dialog opens.",
    "An older panel's report of a kept workspace alone shows the attention dialog with Close, and Restart when needed, but no Retry.",
    "The workspace branch, head and uncommitted files stay exactly as they were.",
    "A core that cannot update, a conflict, a diverged branch or a failed build still fails the Update and opens the attention dialog."
  ],
  "archiveDigest": "c7305491637cb62347ff8ebfea4be9b5fd378934c19c6174ef89dae63956ffb1",
  "specDigest": "faf8aeeb287bb2c782084ab0ff36e64acd08eaf61f3501123a4817131986b438",
  "tasksDigest": "0ff10efdece3abd0d0be5fc0eb6210092c7fdcf2e742e82757cf64bb206152b0",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
