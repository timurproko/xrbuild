# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- third_party/ is tracked: its README plus package folders, while fetched binaries and the four legacy fetched names stay ignored.
- A vendored file skips name checks only when its size and SHA-256 match its package manifest; every other file there fails with a reason.
- The editor hook refuses hand writes into package folders, and package folder ids and the third_party README stay name-checked.
- pnpm vendored verify --upstream fails when a committed file differs from or is absent in the pinned public archive; CI runs it.
- The public-history audit exempts a vendored blob only where every path it has is verified by that commit's manifest.
- stageVendored copies only verified files, always adds the licence and a generated notice, and its output passes the package leak gate.
- The legacy native-deps migration never moves a folder holding vendored.json and moves nothing when Git cannot list tracked files.
- No package is vendored; licences, hosts and the 4, 8 and 32 MiB limits are enforced as confirmed.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "third-party-vendored",
  "sourcePr": 173,
  "archive": "openspec/changes/archive/2026-12-09-third-party-vendored/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-third-party-vendored/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "7d2fa0d8bd54aa049cd4ea2c3d57213a7ae5cdde",
  "acceptanceScenarios": [
    "third_party/ is tracked: its README plus package folders, while fetched binaries and the four legacy fetched names stay ignored.",
    "A vendored file skips name checks only when its size and SHA-256 match its package manifest; every other file there fails with a reason.",
    "The editor hook refuses hand writes into package folders, and package folder ids and the third_party README stay name-checked.",
    "pnpm vendored verify --upstream fails when a committed file differs from or is absent in the pinned public archive; CI runs it.",
    "The public-history audit exempts a vendored blob only where every path it has is verified by that commit's manifest.",
    "stageVendored copies only verified files, always adds the licence and a generated notice, and its output passes the package leak gate.",
    "The legacy native-deps migration never moves a folder holding vendored.json and moves nothing when Git cannot list tracked files.",
    "No package is vendored; licences, hosts and the 4, 8 and 32 MiB limits are enforced as confirmed."
  ],
  "archiveDigest": "762efc9d7bde97d0e079211ccdc201bfc2b65043b0212795998eee0531f37a78",
  "specDigest": "f041129bc4e290d1beb22d2446c4cae9ecfdf3a643f67b7b9e63cb517339b883",
  "tasksDigest": "3b4c987adc5152be1566e009b01b5f5ef58cfc9b97fdfa49c788130050b02807",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
