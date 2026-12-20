# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- In fullscreen the shown side panel fades out with the toolbar, run control and Display card when the mouse rests.
- Any mouse or key input brings the side panel back, and it still reads as shown.
- The side panel stays while the pointer rests on it, a text field in it has focus or a menu is open.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "hands-fullscreen-idle-sidebar",
  "sourcePr": 298,
  "archive": "openspec/changes/archive/2026-12-20-hands-fullscreen-idle-sidebar/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-hands-fullscreen-idle-sidebar/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "753001ad1919446a4adb16f507470da1477de78a",
  "acceptanceScenarios": [
    "In fullscreen the shown side panel fades out with the toolbar, run control and Display card when the mouse rests.",
    "Any mouse or key input brings the side panel back, and it still reads as shown.",
    "The side panel stays while the pointer rests on it, a text field in it has focus or a menu is open."
  ],
  "archiveDigest": "ceb02d1a08202c0a23e957da909eb782f507a91ce256ded8a8d9f1a29ec91de0",
  "specDigest": "79eaed715a0130858a49b2402d3f4711b70817d9a8f91706aaef2e148a5f3a49",
  "tasksDigest": "3d8bea860eb11b643df99bb21da52e08b85e36905615f365f1dea727a2804928",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
