# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The capture button records a video of an eligible Desktop or Station app run and saves one playable clip.
- A stereo run records the left eye alone, and its clip opens in the viewer with one Save… command and no eye choice.
- An interrupted recording keeps a playable part instead of being lost.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "add-pc-video-capture",
  "sourcePr": 836,
  "archive": "openspec/changes/archive/2027-01-01-add-pc-video-capture/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-add-pc-video-capture/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "5a64e57ebf0cddb1d27ac5a37c4360a60b3f53cf",
  "acceptanceScenarios": [
    "The capture button records a video of an eligible Desktop or Station app run and saves one playable clip.",
    "A stereo run records the left eye alone, and its clip opens in the viewer with one Save… command and no eye choice.",
    "An interrupted recording keeps a playable part instead of being lost."
  ],
  "archiveDigest": "f565e8d2b7a67c0520b073215b3003b413ef38bbb402f1d9551d285621096f31",
  "specDigest": "7ce7884cf436523a58a14b9153f8162b086fcf183e0abd773d6f8640c5a7b552",
  "tasksDigest": "19cab9f7e06c23358ea6c9a37085f587919adc13331aa39acc842b7bb3973687",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
