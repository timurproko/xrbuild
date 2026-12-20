# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- On a window wider than the maximum content width with the console drawer open, the page scrollbar sits at the window's right edge and the content keeps its width, centred.
- With the console drawer open, the Apps project sidebar starts level with the first content card and its resize handle spans the gap to the content.
- No row of page content shows between the status bar's fade and its top line, including at 187.5% display scale.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "wide-screen-page-edges",
  "sourcePr": 291,
  "archive": "openspec/changes/archive/2026-12-20-wide-screen-page-edges/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-20-wide-screen-page-edges/acceptance.md",
  "finalizedDate": "2026-12-20",
  "specBaseSha": "8dfc2e40f0be38768015eaf6b5be86479cfed3d6",
  "acceptanceScenarios": [
    "On a window wider than the maximum content width with the console drawer open, the page scrollbar sits at the window's right edge and the content keeps its width, centred.",
    "With the console drawer open, the Apps project sidebar starts level with the first content card and its resize handle spans the gap to the content.",
    "No row of page content shows between the status bar's fade and its top line, including at 187.5% display scale."
  ],
  "archiveDigest": "3b1f63cd70a40df667d4cfaa583c3aab346b88c13e5d8c28910f89a3a24be661",
  "specDigest": "b8264950f1bd20a3ebcad7e0a7efdbdf2113e2369dbf813b5d42e8642c537cd7",
  "tasksDigest": "1db3233df961405095e84bbabfc1087b014c90e0bccd1d535d7b075609394396",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
