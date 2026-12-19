# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The Hands page looks and behaves as before, with every DOM id, class and data attribute kept.
- The 3D view and the live session wire are unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "react-hands-page",
  "sourcePr": 259,
  "archive": "openspec/changes/archive/2026-12-19-react-hands-page/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-19-react-hands-page/acceptance.md",
  "finalizedDate": "2026-12-19",
  "specBaseSha": "06de3a268f563e9ebfd1767ac29b1703e38583e9",
  "acceptanceScenarios": [
    "The Hands page looks and behaves as before, with every DOM id, class and data attribute kept.",
    "The 3D view and the live session wire are unchanged."
  ],
  "archiveDigest": "7ae31e0bd89874e0d00c5092e0b699a57d3f1b780714dd7609dd62a01411a8f0",
  "specDigest": "8edd079dad9483073741c0c2d74bf4a26252743a93496742ad793fd4edfce0d7",
  "tasksDigest": "3be715df5e86a0dc8943c91f09ab87d37153441e741d6a7be357f1c856d9d849",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
