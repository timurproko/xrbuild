# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Hands records on a Browser or Headset run only while its WebXR session is active, Hands is on and a fresh joint stream is verified.
- A run that cannot record Hands says why and starts no recording.
- A saved take keeps joint validity, the page clock and gaps, has no confidence or gesture, and is stamped Browser or Headset.
- A gap, a silent page or an ended run saves a partial take.
- A WebXR take plays in the viewer, and Replay in running app is disabled with its reason.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "webxr-hands",
  "sourcePr": 743,
  "archive": "openspec/changes/archive/2026-12-31-webxr-hands/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-webxr-hands/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "2d310184f5a795fec80f5b36e2ccb636eea75135",
  "acceptanceScenarios": [
    "Hands records on a Browser or Headset run only while its WebXR session is active, Hands is on and a fresh joint stream is verified.",
    "A run that cannot record Hands says why and starts no recording.",
    "A saved take keeps joint validity, the page clock and gaps, has no confidence or gesture, and is stamped Browser or Headset.",
    "A gap, a silent page or an ended run saves a partial take.",
    "A WebXR take plays in the viewer, and Replay in running app is disabled with its reason."
  ],
  "archiveDigest": "0215fb382ad2a7bfed674810e34e355446c5b985c696720adad8c11613cee42a",
  "specDigest": "1b989b676ad382e368e2f6d82dbcddf708932bb3e8227feecbde59afc2850b3a",
  "tasksDigest": "7d07e59297db790a15caa20cfb16ea495257f2ba451041324c01ffd93f59b427",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
