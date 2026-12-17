# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- The native host builds with MSVC 19.44 (VS 14.44); the original observer header still fails there with C2026.
- The split observer script is byte-identical: 18180 bytes, SHA-256 921a1762...dc76d before and after.
- The reviewed prerequisite producer pin matches the new host sources and restores to the old pin with the old header.
- Provider-session builds app_session_test.dll, and the worker catalog selects it instead of failing on binary identity.
- The eight previously failing hand-provider worker and supervisor tests pass against the renamed test DLL.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "native-host-ci-repair",
  "sourcePr": 239,
  "archive": "openspec/changes/archive/2026-12-17-native-host-ci-repair/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-17-native-host-ci-repair/acceptance.md",
  "finalizedDate": "2026-12-17",
  "specBaseSha": "20019c33b7313b8b8544f72adb6f7b341ad3dcc1",
  "acceptanceScenarios": [
    "The native host builds with MSVC 19.44 (VS 14.44); the original observer header still fails there with C2026.",
    "The split observer script is byte-identical: 18180 bytes, SHA-256 921a1762...dc76d before and after.",
    "The reviewed prerequisite producer pin matches the new host sources and restores to the old pin with the old header.",
    "Provider-session builds app_session_test.dll, and the worker catalog selects it instead of failing on binary identity.",
    "The eight previously failing hand-provider worker and supervisor tests pass against the renamed test DLL."
  ],
  "archiveDigest": "908e494e67821f621d93aa26db98f75656e334729778daf6f005213ae2715dc7",
  "specDigest": "5b044dbd87ec4cdaa4e712499dcf87c7227822ffdb8ce9af03221bd6ddd55385",
  "tasksDigest": "110e66e9402670f8894f5912779816ca4f04f4677e89fd06f8229bb501686f91",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
