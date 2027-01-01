# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The readback and report.json name the layer's depth flag, the multisample extension and the draw path.
- A page with the no-depth marker draws straight into the layer multisampled, also after a Render scale change.
- Each Foveation lane ends with one line on whether Foveation reached the drawing and the eye ms at 0 and 1.
- A lane with no GPU trace reads not judged and the run reads incomplete, never done.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "measure-foveation-draw-path",
  "sourcePr": 845,
  "archive": "openspec/changes/archive/2027-01-01-measure-foveation-draw-path/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-measure-foveation-draw-path/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "3ad4285e3ed89061deddd9ff23098d748a1bd350",
  "acceptanceScenarios": [
    "The readback and report.json name the layer's depth flag, the multisample extension and the draw path.",
    "A page with the no-depth marker draws straight into the layer multisampled, also after a Render scale change.",
    "Each Foveation lane ends with one line on whether Foveation reached the drawing and the eye ms at 0 and 1.",
    "A lane with no GPU trace reads not judged and the run reads incomplete, never done."
  ],
  "archiveDigest": "b55dbde9cf1419ff40fa9ce50b1f7c09c357fb680037811758ec1e6196c4d33c",
  "specDigest": "3d52bd1672adb5896828cb5352321447587c08bd3584b15563fb72705d11070d",
  "tasksDigest": "4f1174488374685a64a5cc5cf1e464ca5f0ff21d5997d12f91d5b191701d1fb3",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
