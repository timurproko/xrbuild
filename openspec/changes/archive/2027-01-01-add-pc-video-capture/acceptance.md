# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The capture button records a video of an eligible Desktop or Station app run and saves one playable clip.
- A stereo run records one eye, and its clip opens in the viewer with one Save… command and no eye switch or Compare.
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
  "specBaseSha": "1085540effc09317fdefd3110dc4aae5278ea64e",
  "acceptanceScenarios": [
    "The capture button records a video of an eligible Desktop or Station app run and saves one playable clip.",
    "A stereo run records one eye, and its clip opens in the viewer with one Save… command and no eye switch or Compare.",
    "An interrupted recording keeps a playable part instead of being lost."
  ],
  "archiveDigest": "e6c007a336a75b09ae5d7260beae7674cff30f4418c9bf3b2aead46bdd5fe7b9",
  "specDigest": "0a5f250006691d9708f08a011a664e64a23b3e430ad39a5a23b72834c06d89ec",
  "tasksDigest": "93f8ee6376bb1323f89536e19cb22e056fcef3907e60b5f9e5eff94ba7240508",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
