# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- During a restart with changed files, Apps keeps scrolling and answering the pointer until the updated page is shown.
- The updated page appears with its startup reads finished and the saved scroll, without Reloading or a held frame.
- A press, key or write in progress delays the switch, and a write loads the hidden page again with its result.
- A development reload of changed page files swaps Apps, Plugins and Settings the same way, with no label.
- Without prerendering, the reload holds the old frame with Reloading until the replacement is ready, as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "load-updated-page-in-background",
  "sourcePr": 431,
  "archive": "openspec/changes/archive/2026-12-23-load-updated-page-in-background/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-load-updated-page-in-background/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "d685cf614836b0c1869d6dc7374b4f4c24181c7d",
  "acceptanceScenarios": [
    "During a restart with changed files, Apps keeps scrolling and answering the pointer until the updated page is shown.",
    "The updated page appears with its startup reads finished and the saved scroll, without Reloading or a held frame.",
    "A press, key or write in progress delays the switch, and a write loads the hidden page again with its result.",
    "A development reload of changed page files swaps Apps, Plugins and Settings the same way, with no label.",
    "Without prerendering, the reload holds the old frame with Reloading until the replacement is ready, as before."
  ],
  "archiveDigest": "14f9dd323bd21594291b7b8cf313bcf961e552b4b9f6e2208041bc7e4aa9a20b",
  "specDigest": "1a60bceac8cb9eb28fb2d00016dd8fb8973beb702c7e10d3467c576b4018e0af",
  "tasksDigest": "f16e06304287296922afad50dfecf9036ab2fc37a0174fa27bca6bfeaf6f6c3a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
