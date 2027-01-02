# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Right-clicking a microphone list, or pressing its context-menu key or Shift+F10, opens a menu with Refresh.
- While names are hidden Refresh asks the browser, also after the question was closed, and the list fills once allowed.
- Once names show Refresh only reads the list again, and after a refusal the line about the address bar stays.
- With Headset chosen the list shows Headset microphone, disabled, never asks, and Desktop keeps the saved microphone.
- In Chrome the first opening with Desktop and with Browser asks for the microphone and the list fills once allowed.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "microphone-refresh-menu",
  "sourcePr": 979,
  "archive": "openspec/changes/archive/2027-01-02-microphone-refresh-menu/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-microphone-refresh-menu/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "f747402c6cecf8053699e4268abea644b387488c",
  "acceptanceScenarios": [
    "Right-clicking a microphone list, or pressing its context-menu key or Shift+F10, opens a menu with Refresh.",
    "While names are hidden Refresh asks the browser, also after the question was closed, and the list fills once allowed.",
    "Once names show Refresh only reads the list again, and after a refusal the line about the address bar stays.",
    "With Headset chosen the list shows Headset microphone, disabled, never asks, and Desktop keeps the saved microphone.",
    "In Chrome the first opening with Desktop and with Browser asks for the microphone and the list fills once allowed."
  ],
  "archiveDigest": "39370fc756bcdfcc5391834827afea4b2fc4f3a9a487b234583e772573310f7a",
  "specDigest": "884f547c3c56764c2f272ea41a836110d4261c969b5a9af0f998f378d499f3db",
  "tasksDigest": "116ba51e641d222ef99ba4662a9b2abb20db744dc0be03d0bb0fe4d45d54e655",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
