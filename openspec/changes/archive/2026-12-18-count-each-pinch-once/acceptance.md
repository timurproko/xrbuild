# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A hand lost past the tracking grace period that returns with the same identity and an open hand presses and clicks nothing.
- A pinch reconstructed in a seek's warm-up window is not replayed as a click, even when the first reader frame is the first visible frame.
- Two quick pinches between two render frames give the Interactor two target starts and ends, and the pointer two presses with two clicks.
- A pinch made away from every control is not replayed when the hand later moves over one.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "count-each-pinch-once",
  "sourcePr": 251,
  "archive": "openspec/changes/archive/2026-12-18-count-each-pinch-once/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-18-count-each-pinch-once/acceptance.md",
  "finalizedDate": "2026-12-18",
  "specBaseSha": "53d2a620311f88daa850ee255a81a91e185b3275",
  "acceptanceScenarios": [
    "A hand lost past the tracking grace period that returns with the same identity and an open hand presses and clicks nothing.",
    "A pinch reconstructed in a seek's warm-up window is not replayed as a click, even when the first reader frame is the first visible frame.",
    "Two quick pinches between two render frames give the Interactor two target starts and ends, and the pointer two presses with two clicks.",
    "A pinch made away from every control is not replayed when the hand later moves over one."
  ],
  "archiveDigest": "f937547028a4ff477a47e8f9f9bd9720b348b216e0adecb243c82a460ca3c0de",
  "specDigest": "8eeae9f4c27def357c67465575b99fa1f3922725061fd4ed7c0b9dda39fff4f2",
  "tasksDigest": "13c3563d9aa23ed8f7bbfa17617b0aaeaa4814d0cd757c88fc196a4dc34d91be",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
