# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- An Apps page redraw leaves the AI tab's controls and values exactly as they were.
- A changed AI answer, such as the last provider losing its key, still updates the tab on the next redraw.
- The AI tab never shows a Loading line; Provider and Model read Refreshing until its first answer.
- Tokens per call and Calls per minute sit side by side in one settings column.
- The note under the AI fields is one sentence with no link.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "steady-ai-tab",
  "sourcePr": 558,
  "archive": "openspec/changes/archive/2026-12-25-steady-ai-tab/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-steady-ai-tab/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "2a12b0701e760ac014cd865d481b4ad0e046cb1b",
  "acceptanceScenarios": [
    "An Apps page redraw leaves the AI tab's controls and values exactly as they were.",
    "A changed AI answer, such as the last provider losing its key, still updates the tab on the next redraw.",
    "The AI tab never shows a Loading line; Provider and Model read Refreshing until its first answer.",
    "Tokens per call and Calls per minute sit side by side in one settings column.",
    "The note under the AI fields is one sentence with no link."
  ],
  "archiveDigest": "2291dcdab37dff5b2efcf90f950c5523d96a48ecf17174ecc6a25265972602c0",
  "specDigest": "b71e1f86a273927f9ad7823c194dfc37bdc9d45f6913a388ce3deb8e00dcb105",
  "tasksDigest": "6044803feb160b3e9324a966983d1d20d304e717d6b6c6ccfa7bdd1783c6eac6",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
