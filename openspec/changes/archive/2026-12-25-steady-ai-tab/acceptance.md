# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- An Apps page redraw leaves the AI tab's controls and values exactly as they were.
- A changed AI answer, such as the last provider losing its key, still updates the tab on the next redraw.
- The AI tab never shows a Loading line; Provider and Model read Refreshing until its first answer.
- Tokens per call and Calls per minute sit side by side in one settings column, and the note is one sentence with no link.
- The AI tab is in the App card, never in the Runtime card.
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
  "specBaseSha": "2a12b0701e760ac014cd865d481b4ad0e046cb1b",
  "acceptanceScenarios": [
    "An Apps page redraw leaves the AI tab's controls and values exactly as they were.",
    "A changed AI answer, such as the last provider losing its key, still updates the tab on the next redraw.",
    "The AI tab never shows a Loading line; Provider and Model read Refreshing until its first answer.",
    "Tokens per call and Calls per minute sit side by side in one settings column, and the note is one sentence with no link.",
    "The AI tab is in the App card, never in the Runtime card.",
    "Run presets neither keep nor apply AI settings.",
    "A refused AI settings read keeps the controls drawn and shows the reason under them, as wide as the fields."
  ],
  "archiveDigest": "50a834b14fc84a351b258e68505572f2f29b8700ef14d62dc66d912e8940d4f0",
  "specDigest": "9a5611f6e9b04fa7bcae8ee033724583c5738b313b30634e449c5d4374172457",
  "tasksDigest": "b66cb1e2f0cbb5628cf0044e8ecdb486024e4190f0b9cb51b87f8dc44ab9fc96",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
