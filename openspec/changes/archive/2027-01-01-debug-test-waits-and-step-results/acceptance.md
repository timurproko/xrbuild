# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A Quest connection wait shows `0:20 at most` beside its line, counts down each second and at zero says what comes next instead of `0:00`.
- A full Headset stereo photos run ends on `Step 13 of 13`, and no test logs a step past its total.
- A running test window shows the green dot on its top-right corner, the step count alone under the title and Running on its large line.
- App launch with faults in steps 3 and 4 shows Failed on those two and a green Done on 1, 2 and 5.
- The first row's badge keeps its right edge and height when switching between Tests and Results at 1280 and 390 px.
- An opened result's ZIP row shows only Show in Explorer, and the result's own copy button stays in sight while it is open.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "debug-test-waits-and-step-results",
  "sourcePr": 893,
  "archive": "openspec/changes/archive/2027-01-01-debug-test-waits-and-step-results/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-debug-test-waits-and-step-results/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "10d51c81996a7d1abbef281cd730403735e46aac",
  "acceptanceScenarios": [
    "A Quest connection wait shows `0:20 at most` beside its line, counts down each second and at zero says what comes next instead of `0:00`.",
    "A full Headset stereo photos run ends on `Step 13 of 13`, and no test logs a step past its total.",
    "A running test window shows the green dot on its top-right corner, the step count alone under the title and Running on its large line.",
    "App launch with faults in steps 3 and 4 shows Failed on those two and a green Done on 1, 2 and 5.",
    "The first row's badge keeps its right edge and height when switching between Tests and Results at 1280 and 390 px.",
    "An opened result's ZIP row shows only Show in Explorer, and the result's own copy button stays in sight while it is open."
  ],
  "archiveDigest": "7fe9a16fe58bb67cc17bd25e3ee0dac4a3d0ff4c491c756a785b61a100f3da90",
  "specDigest": "fd55672421828362df390ac01a85f2e01a453be87e2ee1a5c5730d1f792900a8",
  "tasksDigest": "bca950704db17eb26704bf0b2dc47cb8b98f14f0b8c1d167d1d24d694f2b7c4d",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
