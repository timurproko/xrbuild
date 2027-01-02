# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- One Play starts an unattended sweep with the kept Camera recording; Stop prevents the next replay from starting.
- A timed-out or incomplete replay cannot contribute to a verdict, and the measurement check includes an intentional timeout without a saved case.
- Ordinary Turn wait stays at 60 seconds until a saved comparison proves that 40 seconds preserves rates and verdicts on both engines.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "finish-debug-test-time-limit",
  "sourcePr": 935,
  "archive": "openspec/changes/archive/2027-01-02-finish-debug-test-time-limit/",
  "acceptanceManifest": "openspec/changes/archive/2027-01-02-finish-debug-test-time-limit/acceptance.md",
  "finalizedDate": "2027-01-02",
  "specBaseSha": "74d12e90ca927e25a5e93fced64ef30222c9b987",
  "acceptanceScenarios": [
    "One Play starts an unattended sweep with the kept Camera recording; Stop prevents the next replay from starting.",
    "A timed-out or incomplete replay cannot contribute to a verdict, and the measurement check includes an intentional timeout without a saved case.",
    "Ordinary Turn wait stays at 60 seconds until a saved comparison proves that 40 seconds preserves rates and verdicts on both engines."
  ],
  "archiveDigest": "b6ec9c3e053ca222c135057a9af72ba565b9e52602cdcbd8bf7063699c6761d7",
  "specDigest": "617f85dd121b206eb8c2ffd6bb87a81bbdeb5dda013ecc3e23c1a69cbcff402c",
  "tasksDigest": "0c51bcde2a91d1dc32dd6b8a4e2dbace71e4559fff01035d21bddb0f46c49fd4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
