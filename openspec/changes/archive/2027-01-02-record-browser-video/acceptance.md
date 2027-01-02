# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Browser writer captures only the launch-owned, verified Chromium preview viewport.
- Side-by-side video saves the left eye, and navigation or run end preserves playable partials.
- Unsupported browsers and layouts remain unavailable with a reason.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "record-browser-video",
  "sourcePr": 954,
  "archive": "openspec/changes/archive/2027-01-02-record-browser-video/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-record-browser-video/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "828694538bf365469b689301ccee5a7b188d516d",
  "acceptanceScenarios": [
    "The Browser writer captures only the launch-owned, verified Chromium preview viewport.",
    "Side-by-side video saves the left eye, and navigation or run end preserves playable partials.",
    "Unsupported browsers and layouts remain unavailable with a reason."
  ],
  "archiveDigest": "2af82afc4e948f324d2369287ad6328fbea9a428f9caba02e51b60ac64f15acd",
  "specDigest": "259b591664065d1332f1f2c6ec93d6b5c5bc047edfbbf762fc63c263f9c57f4f",
  "tasksDigest": "4b02eb821c239b6ce3109941dfe55fdce4645d50e5e439cbb0b3c404a6dee541",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
