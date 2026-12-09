# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A package's locales folder holds en-US.pak and its FEMININE, MASCULINE and NEUTER variants only.
- Each installed package version adds three links to the shared locale placeholder instead of 165.
- Changing the native host's locale without changing the packaged locale fails the test suite.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "package-host-locale-only",
  "sourcePr": 170,
  "archive": "openspec/changes/archive/2026-12-09-package-host-locale-only/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-package-host-locale-only/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "cfa5e7635821bb91ad70834e91bc8cc32ee1f753",
  "acceptanceScenarios": [
    "A package's locales folder holds en-US.pak and its FEMININE, MASCULINE and NEUTER variants only.",
    "Each installed package version adds three links to the shared locale placeholder instead of 165.",
    "Changing the native host's locale without changing the packaged locale fails the test suite."
  ],
  "archiveDigest": "0ebcaf4b391f5b483db21a2b1b0ad4ce53c26a1be496e087edd0672f4cc62c0f",
  "specDigest": "43aee6bb82b9df1c2c316a7877e4a551a31302cab2dc28f235261badbd2ac2e0",
  "tasksDigest": "85303636dffc4df2400e79483f89352043194c56e6d915f4d31971f0b046993c",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
