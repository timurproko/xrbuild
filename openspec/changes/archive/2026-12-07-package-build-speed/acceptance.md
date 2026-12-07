# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The benchmark package build takes 184 s instead of 671 s on the same machine, measured after each step in design.md.
- Each closure byte is read 17.6 times instead of 21.5, and path checks make 1.04 million lstat calls instead of 10.7 million.
- A staged file changed between the leak gate and the fingerprint now fails the build for every target.
- Every content check before and after the packager and at the end of staging still hashes file contents.
- Pooled passes report progress per file in inventory order and stop on abort or the first failure in inventory order.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "package-build-speed",
  "sourcePr": 141,
  "archive": "openspec/changes/archive/2026-12-07-package-build-speed/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-07-package-build-speed/acceptance.md",
  "finalizedDate": "2026-12-07",
  "specBaseSha": "d081b0cd0c985c6344c25aad2f6a62117e43aa06",
  "acceptanceScenarios": [
    "The benchmark package build takes 184 s instead of 671 s on the same machine, measured after each step in design.md.",
    "Each closure byte is read 17.6 times instead of 21.5, and path checks make 1.04 million lstat calls instead of 10.7 million.",
    "A staged file changed between the leak gate and the fingerprint now fails the build for every target.",
    "Every content check before and after the packager and at the end of staging still hashes file contents.",
    "Pooled passes report progress per file in inventory order and stop on abort or the first failure in inventory order."
  ],
  "archiveDigest": "54d0ff4ae1bb3c06b1fe32f420701eb90ed528413b9c70da970c57768872b602",
  "specDigest": "fcbd7867c5daa74e62767bca2335e0c170947bf91997f31673b8a04f36068619",
  "tasksDigest": "073087406517b5e6b5dceacf4569d7cde4a3bc91ad0479deae7d7ff88a44be71",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
