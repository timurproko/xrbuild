# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Desktop and Browser show Fullscreen under Display and Camera Projection under Input, stacking the two in narrow General settings. Other declarations retain their grouped switches.
- The current mode follows the switch immediately, including live edits, refusals, reload and Stop, without changing how projection is stored or applied.
- Render shows its four dropdowns without a separate reset. The stopped app’s Run preset reset clears Quality and field overrides without changing named presets or another platform’s choices.
- Removing the last Desktop Debug layout through reset also turns off the app’s Overlay, which stays off when a layout is reselected.
- During a run, the preset menu remains locked, Clear override still works per field and Stop restores saved choices.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "clarify-camera-projection-and-render-reset",
  "sourcePr": 249,
  "archive": "openspec/changes/archive/2026-12-18-clarify-camera-projection-and-render-reset/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-18-clarify-camera-projection-and-render-reset/acceptance.md",
  "finalizedDate": "2026-12-18",
  "specBaseSha": "a1b742dbec775986cc6d20d0fddaa63dd2355e83",
  "acceptanceScenarios": [
    "Desktop and Browser show Fullscreen under Display and Camera Projection under Input, stacking the two in narrow General settings. Other declarations retain their grouped switches.",
    "The current mode follows the switch immediately, including live edits, refusals, reload and Stop, without changing how projection is stored or applied.",
    "Render shows its four dropdowns without a separate reset. The stopped app’s Run preset reset clears Quality and field overrides without changing named presets or another platform’s choices.",
    "Removing the last Desktop Debug layout through reset also turns off the app’s Overlay, which stays off when a layout is reselected.",
    "During a run, the preset menu remains locked, Clear override still works per field and Stop restores saved choices."
  ],
  "archiveDigest": "9894e769dce416fe903636c319a035a860d5d5cddd615660813aee17a502fc1c",
  "specDigest": "dbb6c515ce35d098cffc71d74804f3debc08eaf30d8cf330c8c36a5a08af2034",
  "tasksDigest": "037708671ef7c307b18f300a7df9f7b06fd73bb4a47fc1756f0ddca505a82f99",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
