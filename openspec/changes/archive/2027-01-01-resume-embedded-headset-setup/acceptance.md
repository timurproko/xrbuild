# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- Preparation checks the same Headset Setup rows as Build before it copies UI Kit, even when adb is already installed.
- Existing licence and Install controls start only the chosen tool installation and the same run continues when all rows are ready.
- Later preparation failures keep a short reason in the test window and the underlying diagnostic in its report.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "resume-embedded-headset-setup",
  "sourcePr": 862,
  "archive": "openspec/changes/archive/2027-01-01-resume-embedded-headset-setup/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-01-resume-embedded-headset-setup/acceptance.md",
  "finalizedDate": "2027-01-01",
  "specBaseSha": "24f84c8d9e27e8bdd59a1179578451a735353865",
  "acceptanceScenarios": [
    "Preparation checks the same Headset Setup rows as Build before it copies UI Kit, even when adb is already installed.",
    "Existing licence and Install controls start only the chosen tool installation and the same run continues when all rows are ready.",
    "Later preparation failures keep a short reason in the test window and the underlying diagnostic in its report."
  ],
  "archiveDigest": "3ebd6a3a0416e4d50c3690ecda6a67c320a549b889e19ff3811a61cbdc749bca",
  "specDigest": "798c2f592108d7ea0dc55b20dba442d2e9f487a4eb87eca80c1e34a415dd8e8d",
  "tasksDigest": "604e1d29d442c2261dd23d0d50a51b9545d50fe9bb53cc77c65c437f2ca56552",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
