# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- A package whose host, plugin library or app script carries the short name as a settings key, export, type name, string or file name fails the package check and names the file.
- Chance letters in vendor libraries and minified variable names pass the package check.
- The public build CI job fails when a produced ZIP holds a file that carries the build tool's name.
- CI required passes on the pushed head.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "keep-build-tool-short-name-out-of-packages",
  "sourcePr": 447,
  "archive": "openspec/changes/archive/2026-12-23-keep-build-tool-short-name-out-of-packages/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-23-keep-build-tool-short-name-out-of-packages/acceptance.md",
  "finalizedDate": "2026-12-23",
  "specBaseSha": "04c771663739fa40384832ddc8bebded5e4fa47c",
  "acceptanceScenarios": [
    "A package whose host, plugin library or app script carries the short name as a settings key, export, type name, string or file name fails the package check and names the file.",
    "Chance letters in vendor libraries and minified variable names pass the package check.",
    "The public build CI job fails when a produced ZIP holds a file that carries the build tool's name.",
    "CI required passes on the pushed head."
  ],
  "archiveDigest": "9f9cde48fd31313f81b0e22c6df75b47db6aaa07f7e527f31950a2f56a4d5f28",
  "specDigest": "ddc98d559c634b68f83080b10a09d68fe5b0df9b1a68b19a3e762cccf44bcd9d",
  "tasksDigest": "d56c5882c0cf1fe466fad4e4e764b24fef7ded33cea93cefa9fdc05f83bbbd65",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
