# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A photo taken while the app shows MR is the Quest's own picture with the room, saved as one MR photo with no Stereo mark.
- A photo taken in VR, including VR inside a passthrough session, is still two app-drawn eyes with Left, Right and Compare.
- When the Quest's own picture fails in MR, the photo's error notice says why and nothing is saved.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-mr-room-photos",
  "sourcePr": 757,
  "archive": "openspec/changes/archive/2026-12-31-headset-mr-room-photos/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-headset-mr-room-photos/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "28673e5b9eab0b959d111d6ae93b470745737f9c",
  "acceptanceScenarios": [
    "A photo taken while the app shows MR is the Quest's own picture with the room, saved as one MR photo with no Stereo mark.",
    "A photo taken in VR, including VR inside a passthrough session, is still two app-drawn eyes with Left, Right and Compare.",
    "When the Quest's own picture fails in MR, the photo's error notice says why and nothing is saved."
  ],
  "archiveDigest": "630144ea8a624cc6a2bf71c8e5daa40d37d3dc181a9b1140a26705e492365f4d",
  "specDigest": "6867aec5e54c70513fbf38158919ddb4a58676458d40566719625c905b9b49e7",
  "tasksDigest": "e58eb553ca360da7147848f3ec1d824076814abeb7df0abf2396bfddd795a475",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
