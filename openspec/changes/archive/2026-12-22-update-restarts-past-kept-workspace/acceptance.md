# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- An Update that advances core while the workspace stays on its branch restarts the panel by itself, after any app run or recording ends.
- No attention dialog opens for a workspace kept on its branch; a warning notice names the branch and why, with Details and a Logs line.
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
  "specBaseSha": "97c475395d20d54eb64c1c72ff03b4fe171ed7b6",
  "acceptanceScenarios": [
    "An Update that advances core while the workspace stays on its branch restarts the panel by itself, after any app run or recording ends.",
    "No attention dialog opens for a workspace kept on its branch; a warning notice names the branch and why, with Details and a Logs line.",
    "The workspace branch, head and uncommitted files stay exactly as they were.",
    "A core that cannot update, a conflict, a diverged branch or a failed build still fails the Update and opens the attention dialog."
  ],
  "archiveDigest": "bd80b1da7628be08f2a5559b5d8f306a740dc8c6415c6b0b4796b6f34faf4627",
  "specDigest": "1086af09f487fc10ae185f78b08f1b8c46ce619b822e144fc4657e90d0bee879",
  "tasksDigest": "0a1772891e4d9b960d7e5dec5d7d96eae8f1966184547f826a6f736e4c130578",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
