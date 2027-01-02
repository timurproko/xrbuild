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
  "specBaseSha": "48bffb53af30acf886eeefaad34dcb61cb5a9f96",
  "acceptanceScenarios": [
    "Right-clicking a microphone list, or pressing its context-menu key or Shift+F10, opens a menu with Refresh.",
    "While names are hidden Refresh asks the browser, also after the question was closed, and the list fills once allowed.",
    "Once names show Refresh only reads the list again, and after a refusal the line about the address bar stays.",
    "With Headset chosen the list shows Headset microphone, disabled, never asks, and Desktop keeps the saved microphone.",
    "In Chrome the first opening with Desktop and with Browser asks for the microphone and the list fills once allowed."
  ],
  "archiveDigest": "9611dcf1ccca3720b1453c5afbeb886a60eec1e8e9c9f54674bd0ff95f18e352",
  "specDigest": "864a1889ecdf2cce3a0aa8f7d7629b02d3e2f4908e06487dc35a01fa65c5cb20",
  "tasksDigest": "116ba51e641d222ef99ba4662a9b2abb20db744dc0be03d0bb0fe4d45d54e655",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
