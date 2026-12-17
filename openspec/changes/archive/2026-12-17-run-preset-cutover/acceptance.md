# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Run, Publish, Build and Export start only with the receipt of the app's saved Run settings and refuse a stale one with 409.
- An accepted operation keeps its settings snapshot while it waits, and a lost display, tracker or plugin fails it without a substitute.
- A chosen second screen is verified at window placement for native and Browser runs, with no fallback to the primary screen.
- Hands and Debug references resolve from their own libraries; live edits end with the run and deleted Debug ids are never reused.
- An enabled Debug overlay has at most 64 cards in Run, live edits, Build and Export; more is refused before anything is replaced.
- Headset settings and controller bindings reach the published page; building the Headset launcher alone does not change it.
- Packages, exports and published pages carry no screen binding, receipt, workspace path or old preset data.
- The old Run preset file and browser choices are retired without import; Hands, Debug and other settings stay unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "run-preset-cutover",
  "sourcePr": 235,
  "archive": "openspec/changes/archive/2026-12-17-run-preset-cutover/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-17-run-preset-cutover/acceptance.md",
  "finalizedDate": "2026-12-17",
  "specBaseSha": "03897161498a7236d75f67c145264669217af4e3",
  "acceptanceScenarios": [
    "Run, Publish, Build and Export start only with the receipt of the app's saved Run settings and refuse a stale one with 409.",
    "An accepted operation keeps its settings snapshot while it waits, and a lost display, tracker or plugin fails it without a substitute.",
    "A chosen second screen is verified at window placement for native and Browser runs, with no fallback to the primary screen.",
    "Hands and Debug references resolve from their own libraries; live edits end with the run and deleted Debug ids are never reused.",
    "An enabled Debug overlay has at most 64 cards in Run, live edits, Build and Export; more is refused before anything is replaced.",
    "Headset settings and controller bindings reach the published page; building the Headset launcher alone does not change it.",
    "Packages, exports and published pages carry no screen binding, receipt, workspace path or old preset data.",
    "The old Run preset file and browser choices are retired without import; Hands, Debug and other settings stay unchanged."
  ],
  "archiveDigest": "80d1fe8916fa815c77bcaf00d8e45348cddbb8b0e49316cc4adee5562c475707",
  "specDigest": "843f23fc42a55bc33cc288441b8481eb05635a930a8828c0a847e1018e218953",
  "tasksDigest": "7a53599fd92e86e652e0e710dba1077d2ea04e08441a734b581da219ef988e51",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
