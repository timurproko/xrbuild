# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With Smoothing on at a 69 ms display lead, a hand moving at 1 m/s tracked at 60 fps is drawn within 3 mm of where it is when the frame lights the panel.
- With Smoothing on, a pose too old to predict is carried at most Prediction plus the display lead beyond 8 ms.
- At an 8 ms display lead or a shorter one, Smoothing draws the same joints as when the runtime gives no display lead.
- With Smoothing on at a 69 ms display lead, a recorded hand replayed with a PC's own camera arrivals and draw times at about 59 fps steps under half or over 1.5 times its true step in under 45% of draws.
- Smoothing off, a browser, a WebXR session and an older runtime that sends no display lead predict as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "smoothing-display-lead",
  "sourcePr": 451,
  "archive": "openspec/changes/archive/2026-12-23-smoothing-display-lead/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-smoothing-display-lead/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "bc70e0307d6c41014cc345d4afebd717fee382dc",
  "acceptanceScenarios": [
    "With Smoothing on at a 69 ms display lead, a hand moving at 1 m/s tracked at 60 fps is drawn within 3 mm of where it is when the frame lights the panel.",
    "With Smoothing on, a pose too old to predict is carried at most Prediction plus the display lead beyond 8 ms.",
    "At an 8 ms display lead or a shorter one, Smoothing draws the same joints as when the runtime gives no display lead.",
    "With Smoothing on at a 69 ms display lead, a recorded hand replayed with a PC's own camera arrivals and draw times at about 59 fps steps under half or over 1.5 times its true step in under 45% of draws.",
    "Smoothing off, a browser, a WebXR session and an older runtime that sends no display lead predict as before."
  ],
  "archiveDigest": "344c5c95aad5736650aa30b4016044235e9ada2f2b4c5da499d3b946e69f4575",
  "specDigest": "67b519df12e9d5155601350505e95126af67d9454475c8b0bdbdb3d4e5600be8",
  "tasksDigest": "313286faf47568ecf6deb55f2a8a1085d92862e7cd6500b0bd622fcf29ed688d",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
