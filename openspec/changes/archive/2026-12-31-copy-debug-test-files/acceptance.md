# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A saved run's ZIP includes every check log including earlier attempts, its report, and any shareable observations and hand timeline exports.
- Older runs work without altering their originals. Private PC details, raw camera recordings and unrelated process transcripts stay out of the archive.
- Copy file puts an actual file on the Windows clipboard. If that is unavailable, the panel explains why and offers a download.
- Deleting the run removes the ZIP along with its other results.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "copy-debug-test-files",
  "sourcePr": 778,
  "archive": "openspec/changes/archive/2026-12-31-copy-debug-test-files/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-31-copy-debug-test-files/acceptance.md",
  "finalizedDate": "2026-12-31",
  "specBaseSha": "202c070e8748fe201d2350de4e33f4d0223aac2b",
  "acceptanceScenarios": [
    "A saved run's ZIP includes every check log including earlier attempts, its report, and any shareable observations and hand timeline exports.",
    "Older runs work without altering their originals. Private PC details, raw camera recordings and unrelated process transcripts stay out of the archive.",
    "Copy file puts an actual file on the Windows clipboard. If that is unavailable, the panel explains why and offers a download.",
    "Deleting the run removes the ZIP along with its other results."
  ],
  "archiveDigest": "22359a5d9e6996fc62d45b19b00e345648c13e1581693d14fe397053a93b85d3",
  "specDigest": "1d6d8c4f541f039060b23c58433613f395494870e3c691a21a08945d1776c8e5",
  "tasksDigest": "4786cac53e46e195535c3894ded0c78ef01179eb157ae74a7fc9237f99dcf0e9",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
