# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Hovering Rebuild or Restart in the More menu shows no tooltip while they are available and nothing needs a restart.
- Restart still shows why a restart is needed, and a row still shows why it is unavailable.
- Recordings shows no note about the headset keeping a copy in the Meta account.
- Headset stereo photos logs its photo checks with no Media sync line and asks no gallery question.
- A Hands take recorded while the app Sample runs is named Sample on its card and in the viewer's title.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "more-menu-and-recordings-fixes",
  "sourcePr": 852,
  "archive": "openspec/changes/archive/2027-01-01-more-menu-and-recordings-fixes/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-more-menu-and-recordings-fixes/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "5a869505c686dce193406e178b89ff6b244f6919",
  "acceptanceScenarios": [
    "Hovering Rebuild or Restart in the More menu shows no tooltip while they are available and nothing needs a restart.",
    "Restart still shows why a restart is needed, and a row still shows why it is unavailable.",
    "Recordings shows no note about the headset keeping a copy in the Meta account.",
    "Headset stereo photos logs its photo checks with no Media sync line and asks no gallery question.",
    "A Hands take recorded while the app Sample runs is named Sample on its card and in the viewer's title."
  ],
  "archiveDigest": "1e8837c3b0662d093c598eb43f22b6667dea580100493acea31d066a226a67cb",
  "specDigest": "f93b4697f4d468644aecea88894f2e886e0efaebc1dd8dd0818bc571d1766316",
  "tasksDigest": "2409e5bf6bc2350b49c0d84043dd098d16c9ce9658d9dbc3b5ad7be2ade7af17",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
