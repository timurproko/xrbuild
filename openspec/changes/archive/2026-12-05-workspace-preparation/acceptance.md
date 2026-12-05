# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Workspace packages, services, native host and plugins, prepared runtimes and plugin dependencies are entries of one ordered list.
- The Rebuild needed notice reports componentsNeedRebuild and rebuildReasons from the list, and the status bar names the reasons.
- Rebuild prepares every entry that is not ready in list order and restarts when an entry needs it.
- Build refuses before starting a package job while workspace packages no longer match the lockfile, naming Rebuild.
- Run and browser actions prepare services and native output in their own job, as before, through the list.
- Build checks and prepares the runtimes and declared plugin dependencies its package needs through the list entries.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "workspace-preparation",
  "sourcePr": 131,
  "archive": "openspec/changes/archive/2026-12-05-workspace-preparation/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-05-workspace-preparation/acceptance.md",
  "finalizedDate": "2026-12-05",
  "specBaseSha": "67955bfe47363a2832d74952fc9aecb6cc1a427d",
  "acceptanceScenarios": [
    "Workspace packages, services, native host and plugins, prepared runtimes and plugin dependencies are entries of one ordered list.",
    "The Rebuild needed notice reports componentsNeedRebuild and rebuildReasons from the list, and the status bar names the reasons.",
    "Rebuild prepares every entry that is not ready in list order and restarts when an entry needs it.",
    "Build refuses before starting a package job while workspace packages no longer match the lockfile, naming Rebuild.",
    "Run and browser actions prepare services and native output in their own job, as before, through the list.",
    "Build checks and prepares the runtimes and declared plugin dependencies its package needs through the list entries."
  ],
  "archiveDigest": "17e4c111b3330cf6088cb07b33ef478d16492abf11bce0e83f6695a9d401af0d",
  "specDigest": "9fcf7be1781a8ddad01da756dde3f79f54c8fae3511f4f17abc8ebc0925bfca9",
  "tasksDigest": "512a5ee210b00b2738e413601d6019b0dd101fa4ccff00169796fafd3f8bc5e5",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
