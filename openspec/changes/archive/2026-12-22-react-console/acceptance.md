# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The status bar, console tabs, log following and job copy behave as before in Chrome.
- The rebuild dialog keeps its ids and data attributes.
- Each panel page that reaches the console views declares the React import map.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "react-console",
  "sourcePr": 381,
  "archive": "openspec/changes/archive/2026-12-22-react-console/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-22-react-console/acceptance.md",
  "finalizedDate": "2026-12-22",
  "specBaseSha": "34a05f7de585260fc745726687d60b9f20712f8b",
  "acceptanceScenarios": [
    "The status bar, console tabs, log following and job copy behave as before in Chrome.",
    "The rebuild dialog keeps its ids and data attributes.",
    "Each panel page that reaches the console views declares the React import map."
  ],
  "archiveDigest": "af9d3fc476ab541310ebea7fc20661c43eb374301b2998a72c63594e40b81568",
  "specDigest": "29631d6f3333ba5aa9c905c45e1dbed54ce89f4b94895851fb6907379d7e23ba",
  "tasksDigest": "e4e19741b8538892d0eaf1542831ed494349a8269e03cb494d6852e5a7f91efa",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
