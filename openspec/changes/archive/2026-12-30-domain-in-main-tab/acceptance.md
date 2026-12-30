# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Main is the first Runtime tab on Run for Desktop and on Build for Station or Desktop, and Headset and Browser have none.
- A Desktop Run preset saves and restores the Domain Main shows, and App General no longer has a Domain field.
- A preset without a Domain keeps the app's own, and an empty Domain means no Domain.
- Build freezes the Domain of the Run values it admitted, and the hint shows the folder path alone.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "domain-in-main-tab",
  "sourcePr": 696,
  "archive": "openspec/changes/archive/2026-12-30-domain-in-main-tab/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-domain-in-main-tab/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "f61dae4e0eb770780c87b9165a03eedbe7b9f01f",
  "acceptanceScenarios": [
    "Main is the first Runtime tab on Run for Desktop and on Build for Station or Desktop, and Headset and Browser have none.",
    "A Desktop Run preset saves and restores the Domain Main shows, and App General no longer has a Domain field.",
    "A preset without a Domain keeps the app's own, and an empty Domain means no Domain.",
    "Build freezes the Domain of the Run values it admitted, and the hint shows the folder path alone."
  ],
  "archiveDigest": "96dc5b7d9a5191292ec0b258312ffa0f8585d339d9aeb3b6515d336b0107e5da",
  "specDigest": "32cdfbcac06e4683f91eaef1d1c8bfdd4878178689cee25008a3a9cee652340d",
  "tasksDigest": "aa653440fdb1a41a2d0af6421946b82deb8708558672e843a4f7d601429121a3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
