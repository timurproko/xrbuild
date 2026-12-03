# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- Text runtime settings opt in through checked plugin metadata and remain edited only in existing Settings, without Hands or preset additions.
- Real staging and the final config gate admit only the selected owner's declared direct setting value, never the same path elsewhere.
- Workspace, repository, profile and build roots remain blocked through existing author-path normalization and byte checks.
- Build logs name each carried target path setting and value without probing or bundling the file or duplicating the path into portable summaries.
- Desktop folders and ZIPs retain exact checked config bytes in both Embed modes, and native-source delivery binds a fresh scoped config context.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "target-machine-path-setting",
  "sourcePr": 117,
  "archive": "openspec/changes/archive/2026-12-03-target-machine-path-setting/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-03-target-machine-path-setting/acceptance.md",
  "finalizedDate": "2026-12-03",
  "specBaseSha": "fdfe8e4e59c237aac2ebb068ed98aed34b078594",
  "acceptanceScenarios": [
    "Text runtime settings opt in through checked plugin metadata and remain edited only in existing Settings, without Hands or preset additions.",
    "Real staging and the final config gate admit only the selected owner's declared direct setting value, never the same path elsewhere.",
    "Workspace, repository, profile and build roots remain blocked through existing author-path normalization and byte checks.",
    "Build logs name each carried target path setting and value without probing or bundling the file or duplicating the path into portable summaries.",
    "Desktop folders and ZIPs retain exact checked config bytes in both Embed modes, and native-source delivery binds a fresh scoped config context."
  ],
  "archiveDigest": "5c258c95f57c0c467a7fc029ff803b60d575ea93929b5163f4c7750f3766c359",
  "specDigest": "085f9bc68a24fd458413715927bc78d801050515f05dfd6408fcab3a88f323ce",
  "tasksDigest": "e8521806f15397e882445327321d762394e9fea9a80caa29c66d292b1e6a2eba",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
