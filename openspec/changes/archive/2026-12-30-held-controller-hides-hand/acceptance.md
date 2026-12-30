# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Holding a controller hides that side's hand, its ray and its touch from the first frame, and the controller model shows.
- A trigger press while the hand around the controller pinches on the same Button clicks it once, with source controller.
- The other hand keeps drawing, pointing and touching, and a controller lying down hides no hand.
- A put-down controller brings its hand back after 250 ms, and a switch back within that time keeps the hand hidden.
- With Hands only, a controller in the hand leaves that hand drawn; with Controllers only no hand is read.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "held-controller-hides-hand",
  "sourcePr": 687,
  "archive": "openspec/changes/archive/2026-12-30-held-controller-hides-hand/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-30-held-controller-hides-hand/acceptance.md",
  "finalizedDate": "2026-12-30",
  "specBaseSha": "79077bc7bfe6ad0e4ed20f265874b1c1554ba5a9",
  "acceptanceScenarios": [
    "Holding a controller hides that side's hand, its ray and its touch from the first frame, and the controller model shows.",
    "A trigger press while the hand around the controller pinches on the same Button clicks it once, with source controller.",
    "The other hand keeps drawing, pointing and touching, and a controller lying down hides no hand.",
    "A put-down controller brings its hand back after 250 ms, and a switch back within that time keeps the hand hidden.",
    "With Hands only, a controller in the hand leaves that hand drawn; with Controllers only no hand is read."
  ],
  "archiveDigest": "25e208ee8ae85555fd12ac2809e6017bf91d11299c553ef40817e255586673d8",
  "specDigest": "bcf7496220cf550e9d070bd5209eec024353237a905a39b8bb66e1f6c8eb1282",
  "tasksDigest": "ef5857a48565513b136cadfde199f52ca628194ab442412a287241b02894cbd5",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
