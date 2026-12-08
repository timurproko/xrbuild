# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A packaged mesh whose files are hard links into a deployment store reaches Ready from a single-link private copy in the app data folder.
- Later starts reuse the verified copy, and a tampered or newly linked copy is rebuilt once before launch.
- An unexpected or changed file in a hard-linked install fails before any copy is published or executed.
- Every packaged mesh failure, including background verification, appears in host.log with its package-relative cause.
- A runtime whose private copy would exceed 259 characters is refused before copying, with its length logged, on every start.
- A made copy that fails verification is recorded, and later starts of the same package fail at once without copying.
- Single-link installs still verify and run in place, and the single-link rule still applies to every executed file.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "packaged-mesh-private-copy",
  "sourcePr": 148,
  "archive": "openspec/changes/archive/2026-12-08-packaged-mesh-private-copy/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-08-packaged-mesh-private-copy/acceptance.md",
  "finalizedDate": "2026-12-08",
  "specBaseSha": "5c4b0b5669f78960bfce597eceec5c594ef9d145",
  "acceptanceScenarios": [
    "A packaged mesh whose files are hard links into a deployment store reaches Ready from a single-link private copy in the app data folder.",
    "Later starts reuse the verified copy, and a tampered or newly linked copy is rebuilt once before launch.",
    "An unexpected or changed file in a hard-linked install fails before any copy is published or executed.",
    "Every packaged mesh failure, including background verification, appears in host.log with its package-relative cause.",
    "A runtime whose private copy would exceed 259 characters is refused before copying, with its length logged, on every start.",
    "A made copy that fails verification is recorded, and later starts of the same package fail at once without copying.",
    "Single-link installs still verify and run in place, and the single-link rule still applies to every executed file."
  ],
  "archiveDigest": "d6aa9e14821d21941e53f4f13602cb94afa01006c4a9f6be32a11306fe08bfde",
  "specDigest": "d7e7565bc7c26007e0cd35335bc7bf79e1769b08b52dc0cb727d054cdd691a9f",
  "tasksDigest": "03383e260298b6316392f77e0d09fde40f367d16d06d4a5b0061cb620e18e979",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": [
    "A mesh that declares a prerequisite still reads its prerequisite resources from the hard-linked install, where links are refused.",
    "The copy lock is per session; the same user starting one app in two sessions at once can race, though every start re-verifies before launch.",
    "Retirement can remove another version's generation between that version's verification and its launch.",
    "Generations churn when two versions of one app alternate, and nothing removes the mesh folder on uninstall.",
    "Only inventoried files are copied, so a cwd folder that holds no inventoried file is missing in the copy."
  ]
}
```
