# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Embedded Headset builds include the app and do not require publishing.
- Published Headset builds continue to open the published app when Embedded is off.
- Unpublished apps show publication guidance only when Embedded is off.
- The device check covers launch, continued access and offline reopening on a headset.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "headset-embedded-package",
  "sourcePr": 613,
  "archive": "openspec/changes/archive/2026-12-29-headset-embedded-package/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-29-headset-embedded-package/acceptance.md",
  "finalizedDate": "2026-12-29",
  "specBaseSha": "236d011783a57350e1258c549e1bc13735252f8f",
  "acceptanceScenarios": [
    "Embedded Headset builds include the app and do not require publishing.",
    "Published Headset builds continue to open the published app when Embedded is off.",
    "Unpublished apps show publication guidance only when Embedded is off.",
    "The device check covers launch, continued access and offline reopening on a headset."
  ],
  "archiveDigest": "6c05d24c79104626acb9d68ccd79d79f2307ac7aaaf6cfa68828d1e10b85b630",
  "specDigest": "cebe3f6d62bdd6b3fe6f1911b72c9f1afe63205cf83bec3d77acff8397185b2d",
  "tasksDigest": "1d7ea8b6193978a964beca6be93edc404ae32d32cded21ea1a9b8eff8e123b13",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
