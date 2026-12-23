# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- On a desktop app the page predicts hands to the host's copy-to-vblank median plus its own sample-to-copy share plus 8 ms of scan-out, at most 150 ms.
- Until both sides have measured 8 frames, and in a browser or with an older host, the page predicts by the app's displayLatencyMs as before.
- At a 69 ms lead a hand at 1 m/s is drawn within 0.5 mm of where it is when the frame lights the panel.
- At a 69 ms lead a stop at 1 m/s still overshoots under 1 cm once the stopped pose arrived, and at an 8 ms lead the hands' output is unchanged.
- A moving viewer's eye poses are predicted up to 100 ms ahead; a still viewer, a stale pose and a WebXR session get no eye prediction.
- The page painted log line and the debug guide give the measured copy-to-vblank delay.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "measured-display-lead",
  "sourcePr": 428,
  "archive": "openspec/changes/archive/2026-12-23-measured-display-lead/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-measured-display-lead/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "a068f518510b15f5d6e70cfec9c7443638846885",
  "acceptanceScenarios": [
    "On a desktop app the page predicts hands to the host's copy-to-vblank median plus its own sample-to-copy share plus 8 ms of scan-out, at most 150 ms.",
    "Until both sides have measured 8 frames, and in a browser or with an older host, the page predicts by the app's displayLatencyMs as before.",
    "At a 69 ms lead a hand at 1 m/s is drawn within 0.5 mm of where it is when the frame lights the panel.",
    "At a 69 ms lead a stop at 1 m/s still overshoots under 1 cm once the stopped pose arrived, and at an 8 ms lead the hands' output is unchanged.",
    "A moving viewer's eye poses are predicted up to 100 ms ahead; a still viewer, a stale pose and a WebXR session get no eye prediction.",
    "The page painted log line and the debug guide give the measured copy-to-vblank delay."
  ],
  "archiveDigest": "babba9de9838df5a8f82a9264e1cc4a9bf475c035d709ba38d69faf0479552ad",
  "specDigest": "a73268f7332de26f926a1b07bc0c1da4dc4c36e3e0c9a6788202dff2399a234c",
  "tasksDigest": "772c1e36a6ef98936e60ffdf2b92595ebc33d91be4f590ede62acd1fc5b9e9c0",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
