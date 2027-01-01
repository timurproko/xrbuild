# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The preview stays 16:9 and stacks under the controls on narrow cards.
- Render scale changes the pixel inset and coarse tile sizes, not the room framing.
- The Foveation hint explains its extremes, subtle visibility, GPU saving and live effect.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "render-preview-pixels",
  "sourcePr": 857,
  "archive": "openspec/changes/archive/2027-01-01-render-preview-pixels/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-render-preview-pixels/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "7de4a07c93aabebfbe045b77cbaa615f03c16330",
  "acceptanceScenarios": [
    "The preview stays 16:9 and stacks under the controls on narrow cards.",
    "Render scale changes the pixel inset and coarse tile sizes, not the room framing.",
    "The Foveation hint explains its extremes, subtle visibility, GPU saving and live effect."
  ],
  "archiveDigest": "fdb3fc8196faa33b7d6a198197f3503cf56eb104e39e6fddd8eaec45a684c523",
  "specDigest": "7717f16200169f8ffd69952bc0388beaee10f80cce3fb6d907842d9c6fdd816c",
  "tasksDigest": "c3112bc069b37e7f4e20567d8bb40edaf384c17343a8dd5e6b65729b2fb853ad",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
