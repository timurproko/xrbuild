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
  "specBaseSha": "71067ebdf87567929c4625f5d6c8a559a0de03e6",
  "acceptanceScenarios": [
    "Hovering Rebuild or Restart in the More menu shows no tooltip while they are available and nothing needs a restart.",
    "Restart still shows why a restart is needed, and a row still shows why it is unavailable.",
    "Recordings shows no note about the headset keeping a copy in the Meta account.",
    "Headset stereo photos logs its photo checks with no Media sync line and asks no gallery question.",
    "A Hands take recorded while the app Sample runs is named Sample on its card and in the viewer's title."
  ],
  "archiveDigest": "e94d0c7f751be9a66cb7210a11a93afb2e6a7811b731c134d0fbfc0a3f4a7133",
  "specDigest": "d101d400006c7a464127e3a1b88633c39484c273a3aefab32bdd8688319186ca",
  "tasksDigest": "332d9436a6ee52253a587905af597362363a1698e1b0b145d5ad96ae196c5f4f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
