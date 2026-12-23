# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- In a replay of a PC's camera arrivals and draw times at about 59 fps tracking and a 69 ms lead, under 45% of fast frames move the wrist unevenly, with under 6.5 mm step error.
- At tracking 60 fps a new pose's correction is two thirds left at the next draw, half left at 1.5 intervals and gone at three.
- Tracking below 50 fps keeps the one-interval glide, and with the Smoothing layer on a new pose still gets no glide.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "glide-over-three-intervals",
  "sourcePr": 455,
  "archive": "openspec/changes/archive/2026-12-23-glide-over-three-intervals/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-glide-over-three-intervals/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "63641cee5a2b589e9344c57c10eab1d815b56adf",
  "acceptanceScenarios": [
    "In a replay of a PC's camera arrivals and draw times at about 59 fps tracking and a 69 ms lead, under 45% of fast frames move the wrist unevenly, with under 6.5 mm step error.",
    "At tracking 60 fps a new pose's correction is two thirds left at the next draw, half left at 1.5 intervals and gone at three.",
    "Tracking below 50 fps keeps the one-interval glide, and with the Smoothing layer on a new pose still gets no glide."
  ],
  "archiveDigest": "d7c9dd0f333bf669a481d7ea2cebabd4a15b946a96fe5b4db99ff94e6369c418",
  "specDigest": "db3a3e5fb2e4c0812ccd43b4ab1438ea0194674129d9ae832f4b3ee8244fa2f6",
  "tasksDigest": "97d758405c26c091d3473a5ae8f08e786c0f0e0857c8d252050c446ded35daa1",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
