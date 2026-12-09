# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- A host source edit re-verifies only the changed executables: host portable verification dropped from 44.9 s to 1.8 s (benchmark case 5 median).
- A first build searches all native files on worker threads: host portable verification dropped from 42.0 s to 11.6 s (case 1 median).
- An unchanged library is searched again when its previous verification used other roots, another verifier version or another reviewed table.
- The parallel search returns the previous loop's verdict for roots planted at window edges in every decoding and on the real CEF libraries.
- A runtime without a recorded verification key is neither kept unchanged nor reused, and is replaced by a new verified runtime.
- Raising PORTABLE_VERIFIER is enforced by a guard test that fails whenever a verifier rule file changes.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "host-verification-fast",
  "sourcePr": 161,
  "archive": "openspec/changes/archive/2026-12-09-host-verification-fast/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-host-verification-fast/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "2e516239556cce6c01023d1e4aad41d292369fa5",
  "acceptanceScenarios": [
    "A host source edit re-verifies only the changed executables: host portable verification dropped from 44.9 s to 1.8 s (benchmark case 5 median).",
    "A first build searches all native files on worker threads: host portable verification dropped from 42.0 s to 11.6 s (case 1 median).",
    "An unchanged library is searched again when its previous verification used other roots, another verifier version or another reviewed table.",
    "The parallel search returns the previous loop's verdict for roots planted at window edges in every decoding and on the real CEF libraries.",
    "A runtime without a recorded verification key is neither kept unchanged nor reused, and is replaced by a new verified runtime.",
    "Raising PORTABLE_VERIFIER is enforced by a guard test that fails whenever a verifier rule file changes."
  ],
  "archiveDigest": "611a2e3043ee08b8e13f8d6f9e41e76eea8f9f4eef41aa5835d84d9d42dd3abe",
  "specDigest": "9ac27d4029f9f8d9e7156ea8666021cd2dce0cbc4ba857862322ce2ef06b8caf",
  "tasksDigest": "b20a2a537b3506b952648ebae575517b1aa1ba631215e10abdb7d48e0d28148f",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
