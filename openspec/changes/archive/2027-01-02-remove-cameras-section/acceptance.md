# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The product menu has no Cameras entry, and `/calibration/` redirects to Apps.
- Hands, the native tracker, recordings and the Calibration data path setting work as before.
- Rebuild still runs each selected plugin's native-rebuild contribution, including the camera bridge.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "remove-cameras-section",
  "sourcePr": 978,
  "archive": "openspec/changes/archive/2027-01-02-remove-cameras-section/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-remove-cameras-section/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "9b21d7ecd084b1e3ae5d1a4f5a11707b9781bb5a",
  "acceptanceScenarios": [
    "The product menu has no Cameras entry, and `/calibration/` redirects to Apps.",
    "Hands, the native tracker, recordings and the Calibration data path setting work as before.",
    "Rebuild still runs each selected plugin's native-rebuild contribution, including the camera bridge."
  ],
  "archiveDigest": "b6ca7d40b90738ab82a614ea1e2ee2edb7b791ad5a324aa6d6af0276821c6f49",
  "specDigest": "2c6f3a27e7abcce16a24f731a2d3805581292d69ec40189393462796f8420527",
  "tasksDigest": "f6ab62d1a38841bba826bed45154ecaac8445042fa6f43a8c2ee5a6c2333b504",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
