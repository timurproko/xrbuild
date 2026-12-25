# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With no correction layer, hands are drawn from a sample taken at the draw time, not the display time.
- With a correction layer, the sample time and the lead the layer receives are unchanged.
- In a replay of the recorded hand, moving wrist jitter without a layer is 1.5 mm against 5.4 mm at the measured lead.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "no-layer-hands-like-hands-view",
  "sourcePr": 538,
  "archive": "openspec/changes/archive/2026-12-25-no-layer-hands-like-hands-view/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-25-no-layer-hands-like-hands-view/acceptance.md",
  "finalizedDate": "2026-12-25",
  "specBaseSha": "d5d13937944ba54eb1cec1e5a3b4ed7b1582ab07",
  "acceptanceScenarios": [
    "With no correction layer, hands are drawn from a sample taken at the draw time, not the display time.",
    "With a correction layer, the sample time and the lead the layer receives are unchanged.",
    "In a replay of the recorded hand, moving wrist jitter without a layer is 1.5 mm against 5.4 mm at the measured lead."
  ],
  "archiveDigest": "5898c1eef09be0cd662b09bc0ab9660c70c1045e6d40cb7d45e3d225d8874aaa",
  "specDigest": "1b196bf960689b00258855ef8bfc703a42872775e578109d447bf41388d3eb61",
  "tasksDigest": "68b59d0848843c89465fabe538fb97344d6bdebe77bd79e6093c55e68644670a",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
