# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Ordinary Environment controls remain Color-only and Color packages contain no HDR panorama.
- HDR test packages include just their selected panorama and its required attribution files.
- The comparison reports package sizes, first-frame timing, frame times and HDR load time or identifies missing readings.
- The test performs technical sampling off-head and asks a wearer only to inspect the HDR backdrop.
- A stale session cannot contribute samples or cause cleanup to stop its replacement.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "measure-headset-hdr",
  "sourcePr": 958,
  "archive": "openspec/changes/archive/2027-01-02-measure-headset-hdr/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-measure-headset-hdr/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "f12ccfeb301af861e10a9ccb7a8dbc92366eeecd",
  "acceptanceScenarios": [
    "Ordinary Environment controls remain Color-only and Color packages contain no HDR panorama.",
    "HDR test packages include just their selected panorama and its required attribution files.",
    "The comparison reports package sizes, first-frame timing, frame times and HDR load time or identifies missing readings.",
    "The test performs technical sampling off-head and asks a wearer only to inspect the HDR backdrop.",
    "A stale session cannot contribute samples or cause cleanup to stop its replacement."
  ],
  "archiveDigest": "f9db3c7f12d5d395630e7244681ef72d606525c2dde44b886c56b4ec7c51d1d1",
  "specDigest": "b2f0360c86a6069f6f9b14d3c6dea6e19e3d8d6b8adf6f12968b6c5b3b008dbf",
  "tasksDigest": "0d012c7b077cb0c80bef244e8921c77812622b4d50164d14b0de77cc1e2ccca2",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
