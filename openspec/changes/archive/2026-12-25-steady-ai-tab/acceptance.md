# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- An Apps page redraw leaves the AI tab's controls and values exactly as they were.
- A changed AI answer, such as the last provider losing its key, still updates the tab on the next redraw.
- The AI tab never shows a Loading line; Provider and Model read Refreshing until its first answer.
- Tokens per call and Calls per minute sit side by side in one settings column, and the note is one sentence with no link.
- The AI tab is in the App card, never in the Runtime card.
- A Headset app whose plugin list has not answered yet already shows its AI tab and keeps a saved AI tab selected.
- Run presets neither keep nor apply AI settings.
- A refused AI settings read keeps the controls drawn and shows the reason under them, as wide as the fields.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "steady-ai-tab",
  "sourcePr": 558,
  "archive": "openspec/changes/archive/2026-12-25-steady-ai-tab/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-steady-ai-tab/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "28ce8edb7d1cb11c9ef5b6147fd84736353d7159",
  "acceptanceScenarios": [
    "An Apps page redraw leaves the AI tab's controls and values exactly as they were.",
    "A changed AI answer, such as the last provider losing its key, still updates the tab on the next redraw.",
    "The AI tab never shows a Loading line; Provider and Model read Refreshing until its first answer.",
    "Tokens per call and Calls per minute sit side by side in one settings column, and the note is one sentence with no link.",
    "The AI tab is in the App card, never in the Runtime card.",
    "A Headset app whose plugin list has not answered yet already shows its AI tab and keeps a saved AI tab selected.",
    "Run presets neither keep nor apply AI settings.",
    "A refused AI settings read keeps the controls drawn and shows the reason under them, as wide as the fields."
  ],
  "archiveDigest": "ca2b6ce5c000ebc2e7994d349b4b0fa01bc09814b6611a725ba20299b63eb2db",
  "specDigest": "c034b19287247a50835249b06195876350d8dc25b4cc63f08f8745a7313c45aa",
  "tasksDigest": "7bb6f44ebc4c6ba0eb6a98086937814375d472bf55c20f9b60d945dde23f61d3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
