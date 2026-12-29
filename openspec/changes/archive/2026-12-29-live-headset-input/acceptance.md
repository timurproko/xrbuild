# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A headset app's Input stays editable while it runs, and a change applies to that run only.
- Turning Hands or Controllers on mid-run starts it in the same session without a restart.
- A press made while Controllers is off never clicks after it turns on, and Hands off releases a hold at once.
- A headset Run admits the saved Hands preset and stages controller models whatever Input it started with.
- Build and Publish still request only what the saved Input asks, and another run of the app keeps Input locked.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "live-headset-input",
  "sourcePr": 620,
  "archive": "openspec/changes/archive/2026-12-29-live-headset-input/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-live-headset-input/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "236d011783a57350e1258c549e1bc13735252f8f",
  "acceptanceScenarios": [
    "A headset app's Input stays editable while it runs, and a change applies to that run only.",
    "Turning Hands or Controllers on mid-run starts it in the same session without a restart.",
    "A press made while Controllers is off never clicks after it turns on, and Hands off releases a hold at once.",
    "A headset Run admits the saved Hands preset and stages controller models whatever Input it started with.",
    "Build and Publish still request only what the saved Input asks, and another run of the app keeps Input locked."
  ],
  "archiveDigest": "bd0b1a1a82fb13184eadb5db127ad90211a653911308d6075d9b81dc14b7b891",
  "specDigest": "cb3a3d8e841bf949b3f11b03d8796b394d1bc7ed9c0ec2b6126fd9f04b75364a",
  "tasksDigest": "846fa8acf57f6824d606dab3db018dc272027e4fd9a0bbc13e89304009ba8d54",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
