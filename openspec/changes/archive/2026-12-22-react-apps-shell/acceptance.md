# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Apps sidebar renders project rows, tabs and loading recovery with React components.
- The version and project context menus retain their existing DOM mount identifiers.
- The Apps page script loads as area modules under a bootstrap of at most 300 lines.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "react-apps-shell",
  "sourcePr": 309,
  "archive": "openspec/changes/archive/2026-12-22-react-apps-shell/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-react-apps-shell/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "9a8e76d150ed96cd34a27f6c7cf924d493ef83eb",
  "acceptanceScenarios": [
    "The Apps sidebar renders project rows, tabs and loading recovery with React components.",
    "The version and project context menus retain their existing DOM mount identifiers.",
    "The Apps page script loads as area modules under a bootstrap of at most 300 lines."
  ],
  "archiveDigest": "7fe97e2dbabbef584140b9368c174c472a70371508db770154ab43cbf75f8e76",
  "specDigest": "781caa81efd27cd19abec2965d64ad7a1b930b90f003c5a8e8da1562d61ecb31",
  "tasksDigest": "aeddc7adf44023073dbb93bcae543831d2b6f19b7b0c945da953db753a67eeb8",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
