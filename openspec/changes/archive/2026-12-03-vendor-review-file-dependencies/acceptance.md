# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Independently pinned file dependencies retain exact source, destination, byte hash and finding checks through ordinary Build and native-source delivery.
- Dotted dependency identities resolve by unique declaration lookup without turning identity strings into filesystem paths.
- One supplier pin supports two loader destinations only with a separate exact review for each independently checked copy.
- Compiler-runtime file and directory pins use the same review mechanism without supplier-name or machine-installation exemptions.
- Protected author roots, credentials, keys, dot-files and raw-byte identity fingerprints remain blocking; conservative common-word matches remain unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "vendor-review-file-dependencies",
  "sourcePr": 115,
  "archive": "openspec/changes/archive/2026-12-03-vendor-review-file-dependencies/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-03-vendor-review-file-dependencies/acceptance.md",
  "finalizedDate": "2026-12-03",
  "specBaseSha": "fb3189c374aa2dbaaaedc06e86e5bc6e70e45b8d",
  "acceptanceScenarios": [
    "Independently pinned file dependencies retain exact source, destination, byte hash and finding checks through ordinary Build and native-source delivery.",
    "Dotted dependency identities resolve by unique declaration lookup without turning identity strings into filesystem paths.",
    "One supplier pin supports two loader destinations only with a separate exact review for each independently checked copy.",
    "Compiler-runtime file and directory pins use the same review mechanism without supplier-name or machine-installation exemptions.",
    "Protected author roots, credentials, keys, dot-files and raw-byte identity fingerprints remain blocking; conservative common-word matches remain unchanged."
  ],
  "archiveDigest": "5013b120e82c7c812b5d38b64328abfa6d7f878592ba69b883ba7288b5a85e8e",
  "specDigest": "919ab1a7746e32bf81e74f377f325901019986ce44c15dbef758ed0db6b6a6d7",
  "tasksDigest": "c3bfb8980dccc91d2ba47559baaade3366561274d1f56a5d0c46322f5205d1ee",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
