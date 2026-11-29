# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Platform targets receive immutable verified inventories and portable metadata, with one writable output root; older packagers retain a warning-emitting shim for one release.
- Source-requesting targets consume the shared source-export producer; both input roots are guarded and fingerprint-checked after preparation and on success or failure.
- Headset packages embed the complete staged source and built app into generated assets before compilation and signing while preserving the canonical published route.
- External tools run only through reviewed pre-bound operations with declared read resources and exact lock filenames; ordinary target subprocesses remain blocked.
- Headset signing preserves existing identities and versioned output, keeps generations and caches under the output root, and never installs tools or activates a device implicitly.
- Target documentation describes payload-manifest resolution, the compatibility period, explicit tool provisioning and the unchanged nested-local-package source-staging limitation.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "platform-targets",
  "sourcePr": 82,
  "archive": "openspec/changes/archive/2026-11-29-platform-targets/",
  "acceptanceManifest": "openspec/changes/archive/2026-11-29-platform-targets/acceptance.md",
  "finalizedDate": "2026-11-29",
  "specBaseSha": "64ce8b8e6e0a7ff3374738fc3b332641873ab29d",
  "acceptanceScenarios": [
    "Platform targets receive immutable verified inventories and portable metadata, with one writable output root; older packagers retain a warning-emitting shim for one release.",
    "Source-requesting targets consume the shared source-export producer; both input roots are guarded and fingerprint-checked after preparation and on success or failure.",
    "Headset packages embed the complete staged source and built app into generated assets before compilation and signing while preserving the canonical published route.",
    "External tools run only through reviewed pre-bound operations with declared read resources and exact lock filenames; ordinary target subprocesses remain blocked.",
    "Headset signing preserves existing identities and versioned output, keeps generations and caches under the output root, and never installs tools or activates a device implicitly.",
    "Target documentation describes payload-manifest resolution, the compatibility period, explicit tool provisioning and the unchanged nested-local-package source-staging limitation."
  ],
  "archiveDigest": "e385de0032c02f572b84ada39ff2bb34eacddc51ff1acca4720d3706b7ec897c",
  "specDigest": "725a3f798c9fdaefce15c4ce7fb9fd75cd5a46fcf6841a84edd1278ea5a89ec9",
  "tasksDigest": "7acdee67517362f8b417b6a497b9895aace02888c257f240ca990e53f90dcec2",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
