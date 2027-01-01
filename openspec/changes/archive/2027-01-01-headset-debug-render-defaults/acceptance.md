# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Headset Run and Embedded Headset package start in MR at 200% with Anti-aliasing On, and do not change saved Output.
- Headset Render variants keeps its Anti-aliasing, Render scale and Foveation settings. VR observations return to MR before questions.
- All steps shares one five-minute wear limit. Headset VR and MR keeps one two-minute worn comparison and never reports idle statistics as frame timings.
- Embedded Headset package groups its MR observations and checks the server after a separate ten-minute off-head wait.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-debug-render-defaults",
  "sourcePr": 867,
  "archive": "openspec/changes/archive/2027-01-01-headset-debug-render-defaults/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-headset-debug-render-defaults/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "d479670fe1bd20f0742fdf019d1c3e4a250f41dc",
  "acceptanceScenarios": [
    "Headset Run and Embedded Headset package start in MR at 200% with Anti-aliasing On, and do not change saved Output.",
    "Headset Render variants keeps its Anti-aliasing, Render scale and Foveation settings. VR observations return to MR before questions.",
    "All steps shares one five-minute wear limit. Headset VR and MR keeps one two-minute worn comparison and never reports idle statistics as frame timings.",
    "Embedded Headset package groups its MR observations and checks the server after a separate ten-minute off-head wait."
  ],
  "archiveDigest": "46d3e1e486d6604e00278f019b7126e7b9df167886dc022ab71395b8a9b88393",
  "specDigest": "9c0c5869caa1e7c6afff7b3c2a222febca347e47bab8d100f4a4a67305c1d2dc",
  "tasksDigest": "21989ca02965118d9677a32b45483fbad75ff0a523e8d3f61a2b7b2f314dbad1",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
