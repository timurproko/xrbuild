# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Glass Button labels and icons use darker ink at full press and recover normal ink on release, cancellation or disable without changing input behavior.
- Custom Button ink accepts modern CSS color syntax, and themes without a pressed token retain their existing look.
- Opted-in App sliders show keyboard-accessible stepped values, save numeric edits while idle, and restore the saved value after a temporary run override.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "ui-kit-pressed-ink",
  "sourcePr": 231,
  "archive": "openspec/changes/archive/2026-12-16-ui-kit-pressed-ink/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-16-ui-kit-pressed-ink/acceptance.md",
  "finalizedDate": "2026-12-16",
  "specBaseSha": "795b9b1bf2cb84c5c9519260a3392c9c77a2aaa5",
  "acceptanceScenarios": [
    "Glass Button labels and icons use darker ink at full press and recover normal ink on release, cancellation or disable without changing input behavior.",
    "Custom Button ink accepts modern CSS color syntax, and themes without a pressed token retain their existing look.",
    "Opted-in App sliders show keyboard-accessible stepped values, save numeric edits while idle, and restore the saved value after a temporary run override."
  ],
  "archiveDigest": "c797bb77743ac6b0ef7025e96cc1588a52dd361696790b478a0a7a3a00e70a60",
  "specDigest": "b92e299e0df63b65f77caee8b37dcc4cf9f10599f1dcbe9f0e11d936693819a6",
  "tasksDigest": "358c1980a016dd2f6a2df62da41ed4159fcaf5d2c43ce077a5662fee5fa7be25",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
