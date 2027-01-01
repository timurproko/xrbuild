# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A 60 second two-hand Headset take measures 2.19 MB and a Desktop take from the tracker recording 1.01 MB.
- First Play of a 60 second take measures 431 ms and the second Play 52 ms through the real playback.
- A take killed mid-recording opens with every complete block and loses under a second of input.
- Recovery publishes a finished take once, and refuses one whose writer may still be alive.
- JSON v3, v2 and native recordings open as before and the whole recorder suite passes.
- A saved binary take shows its still, steps frames, saves In and Out and refuses a changed file in Chrome.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "binary-hand-takes",
  "sourcePr": 881,
  "archive": "openspec/changes/archive/2027-01-01-binary-hand-takes/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-binary-hand-takes/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "190c9cec016795aac90ebcf8f547fa7bc9ef4d12",
  "acceptanceScenarios": [
    "A 60 second two-hand Headset take measures 2.19 MB and a Desktop take from the tracker recording 1.01 MB.",
    "First Play of a 60 second take measures 431 ms and the second Play 52 ms through the real playback.",
    "A take killed mid-recording opens with every complete block and loses under a second of input.",
    "Recovery publishes a finished take once, and refuses one whose writer may still be alive.",
    "JSON v3, v2 and native recordings open as before and the whole recorder suite passes.",
    "A saved binary take shows its still, steps frames, saves In and Out and refuses a changed file in Chrome."
  ],
  "archiveDigest": "e3586732d295eb9f286456e924e8d504b5652c13b6057f4bc3a7cef33b07568b",
  "specDigest": "674f2102f160d32333bd11932cfffb25a99ab8c3d39a056f785a032628785606",
  "tasksDigest": "d4208201da37eca11e8792b747d392f425a9ed7dd1bad4d4575f196f645c3984",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
