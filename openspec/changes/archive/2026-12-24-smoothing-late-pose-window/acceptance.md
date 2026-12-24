# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- With Smoothing on at a 69 ms display lead, a pose far older than its window is carried to the window's limit: the measured delay plus 1.5 tracker intervals, never under Prediction, plus 61 ms and half an interval of fade, at tracking 60 fps with poses 25 ms late and at 30 fps with poses 40 ms late.
- With Smoothing on at a 69 ms display lead, a recorded hand replayed with a PC's own camera arrivals and draw times at tracking about 31 and 26 fps trails no more than 1 mm beyond the hand filter's wrist in the same replay.
- With Smoothing on at a 69 ms display lead, a hand moving at 1 m/s tracked at 60 fps is still drawn within 3 mm of where it is when the frame lights the panel, and the PC timing replay at about 59 fps still steps unevenly in under 45% of draws.
- Smoothing off predicts as before.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "smoothing-late-pose-window",
  "sourcePr": 472,
  "archive": "openspec/changes/archive/2026-12-24-smoothing-late-pose-window/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-24-smoothing-late-pose-window/acceptance.md",
  "finalizedDate": "2026-12-24",
  "specBaseSha": "74bfd4d585a1639af9cec67524d3f9abca47da87",
  "acceptanceScenarios": [
    "With Smoothing on at a 69 ms display lead, a pose far older than its window is carried to the window's limit: the measured delay plus 1.5 tracker intervals, never under Prediction, plus 61 ms and half an interval of fade, at tracking 60 fps with poses 25 ms late and at 30 fps with poses 40 ms late.",
    "With Smoothing on at a 69 ms display lead, a recorded hand replayed with a PC's own camera arrivals and draw times at tracking about 31 and 26 fps trails no more than 1 mm beyond the hand filter's wrist in the same replay.",
    "With Smoothing on at a 69 ms display lead, a hand moving at 1 m/s tracked at 60 fps is still drawn within 3 mm of where it is when the frame lights the panel, and the PC timing replay at about 59 fps still steps unevenly in under 45% of draws.",
    "Smoothing off predicts as before."
  ],
  "archiveDigest": "5f51a1b38b0d8921e4fa9122987843fdc91749a2dadfab09d0da401ceb3772d6",
  "specDigest": "4c506e0f65d0ba58a925cc500dcdea47b01f04a831ab9151ae6fd579cc8d182e",
  "tasksDigest": "dd5fad4487186091bc6cffecb9877af3fe0c53412a9fe2f4330e168207b0a400",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
