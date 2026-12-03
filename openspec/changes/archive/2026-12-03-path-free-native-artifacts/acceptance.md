# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Core-built host and supervisor pass the unchanged author-path gate without binary patching or path exceptions.
- Portable recipe changes and stale or replaced cached output require Rebuild instead of a source-local fallback.
- Native output is scanned before activation and bound to the copied package inventory through SHA-256.
- Relocated Desktop launch renders with write-denied install files, hidden source inputs and no ambient build tools.
- Developer identity and provider ABI remain unchanged; neutral branding and offline source export remain C2b.2 proposals.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "path-free-native-artifacts",
  "sourcePr": 118,
  "archive": "openspec/changes/archive/2026-12-03-path-free-native-artifacts/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-03-path-free-native-artifacts/acceptance.md",
  "finalizedDate": "2026-12-03",
  "specBaseSha": "8417dc615b68ca88de9e08b8130c79a21e8916cf",
  "acceptanceScenarios": [
    "Core-built host and supervisor pass the unchanged author-path gate without binary patching or path exceptions.",
    "Portable recipe changes and stale or replaced cached output require Rebuild instead of a source-local fallback.",
    "Native output is scanned before activation and bound to the copied package inventory through SHA-256.",
    "Relocated Desktop launch renders with write-denied install files, hidden source inputs and no ambient build tools.",
    "Developer identity and provider ABI remain unchanged; neutral branding and offline source export remain C2b.2 proposals."
  ],
  "archiveDigest": "f6e1abff8f246918439e89c6ae4a810c733c71f49b576ce95cb46d64ecc037ea",
  "specDigest": "1f7451e35cfe6a6bca0147910d36b0ca978b434376a5f000cfa13d162c210e02",
  "tasksDigest": "d5dae1b0ac02655c2bee3a65f77c20387fbf5026922b3fe1a6817ef67332ead4",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
