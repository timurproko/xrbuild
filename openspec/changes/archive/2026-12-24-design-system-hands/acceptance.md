# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Hands page opens with its header, run control, Setup form and four tabs drawn by React from the design system.
- The Setup and Display controls change the page and persist as before.
- The tab strip folds extra tabs into a More menu and remembers the open tab.
- Editing an adjustment saves quietly and offers Retry and Use saved after a failure.
- The Add layer dropdown and the layer cards are the same parts in the Hands page and the Apps Hands dialog.
- The Hands page's React files read no node out of the document.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "design-system-hands",
  "sourcePr": 480,
  "archive": "openspec/changes/archive/2026-12-24-design-system-hands/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-design-system-hands/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "41296a99b591e927012ffa8cba80520f40ee1283",
  "acceptanceScenarios": [
    "The Hands page opens with its header, run control, Setup form and four tabs drawn by React from the design system.",
    "The Setup and Display controls change the page and persist as before.",
    "The tab strip folds extra tabs into a More menu and remembers the open tab.",
    "Editing an adjustment saves quietly and offers Retry and Use saved after a failure.",
    "The Add layer dropdown and the layer cards are the same parts in the Hands page and the Apps Hands dialog.",
    "The Hands page's React files read no node out of the document."
  ],
  "archiveDigest": "a9c7982f2b7c5e00ea930d532d6da343b69e56a47f46ba665e66d58bffaf66e0",
  "specDigest": "fd9012a50ab2eafb2aeffbff20d6b0c5969f3006d4a32d4a2b3fe2023d77957a",
  "tasksDigest": "e719befdcf438ca2b3bdb8dc12fd53d98edfe534ee87cea440bd2ae2e6cd4b57",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
